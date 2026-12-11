import { useState } from "react";
import Button from "./components/Button";
import Checkbox from "./components/Checkbox";
import PlayProcess from "./PlayProcess";
import {
  PLAY_DEFAULTS,
  generatePlay,
  labelSimilarity,
  nextArticleId,
  type DocSetup,
  type PlaySettings,
  type PlayWorld,
} from "./playgroundModel";

const DECISION_RANGES: { label: string; from: keyof PlaySettings; to: keyof PlaySettings }[] = [
  { label: "Duplikat D", from: "duplicateFrom", to: "duplicateTo" },
  { label: "Fuzja F", from: "fusionFrom", to: "fusionTo" },
  { label: "Add A", from: "addFrom", to: "addTo" },
  { label: "Redundant R", from: "rejectFrom", to: "rejectTo" },
];

function cut(value: number): string {
  const text = Number.isInteger(value) ? value.toFixed(0) : String(value);
  return text.replace("-", "−");
}

function Field({
  label,
  value,
  step = 1,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="play-field">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={Number.isFinite(value) ? value : 0}
        onChange={(event) => onChange(event.target.value === "" ? 0 : Number(event.target.value))}
      />
    </label>
  );
}

function articleTitle(id: string): string {
  if (id === "A") return "A · źródło";
  return `${id} · artykuł`;
}

export default function Playground({ hidden = false }: { hidden?: boolean }) {
  const [settings, setSettings] = useState<PlaySettings>(PLAY_DEFAULTS);
  const [world, setWorld] = useState<PlayWorld | null>(null);
  const [labeled, setLabeled] = useState(false);
  const [generation, setGeneration] = useState(0);
  const nextId = nextArticleId(settings.docs.map((doc) => doc.id));
  const nMax = Math.max(2, settings.window - 1);

  function patch(partial: Partial<PlaySettings>) {
    setSettings((current) => ({ ...current, ...partial }));
  }

  function patchDoc(id: string, partial: Partial<DocSetup>) {
    setSettings((current) => ({
      ...current,
      docs: current.docs.map((doc) => (doc.id === id ? { ...doc, ...partial } : doc)),
    }));
  }

  return (
    <section className="panel wide playground" hidden={hidden}>
      <header className="play-heading">
        <h2>Playground symboliczny</h2>
      </header>
      <details className="play-help">
        <summary>Jak to działa?</summary>
        <div className="play-help-body">
          <ol className="play-process">
            <li>
              <strong>Fakty.</strong> Każdy artykuł ma własną listę: AF1, AF2… dla A, BF1, BF2… dla B itd.
              A jest źródłem, do którego dokładamy informacje. X zawiera fakty nie na temat.
            </li>
            <li>
              <strong>Podobieństwa faktów.</strong> Między artykułami losujemy wagi z ustawionych zakresów,
              domyślnie 0-1 dla artykułów na temat i -1-0 dla szumu. Losowanie jest jednostajne.
              W tym samym artykule waga maleje liniowo z odległością indeksów. Ten sam fakt ma wagę 1.
              Raz ustalone wagi nie zmieniają się podczas scalania.
            </li>
            <li>
              <strong>Wstrzyknięcie.</strong> Z zadanym prawdopodobieństwem kopiujemy fakt w losowe miejsce innego artykułu.
              Oryginał zostaje. Fakty A mogą trafić do B, C itd., fakty pozostałych artykułów również do A,
              a szum do każdego artykułu na temat. Wartość 0 wyłącza kopiowanie.
            </li>
            <li>
              <strong>Okna i zdania.</strong> Okno przesuwa się o jeden fakt i nie przekracza granicy artykułu.
              Przy 20 faktach i oknie 10 mamy 11 okien: 1-10, 2-11, aż do 11-20.
              Z każdego okna losujemy jedno zdanie, np. AF2 + AF5 + AF7.
              Liczba wybranych faktów jest stała albo losowa, od 2 do długości ustawionego okna minus 1,
              o ile w artykule jest wystarczająco dużo faktów. Krótszy artykuł tworzy jedno okno.
            </li>
            <li>
              <strong>Dwie tabele.</strong> Pierwsza pokazuje wagi faktów A względem faktów pozostałych artykułów.
              Druga porównuje gotowe zdania. W obu wiersze należą do źródła, a kolumny do pozostałych artykułów i szumu.
            </li>
            <li>
              <strong>Średnia albo Best-Match.</strong> Zwykła średnia uwzględnia wszystkie pary faktów:
              zdanie z 3 faktami i zdanie z 4 faktami dają 12 par.
              Best-Match dla każdego faktu zdania z kolumny wybiera największą wagę względem zdania z wiersza
              i uśrednia te maksima. Te metody dają różne wyniki przy tych samych progach.
            </li>
            <li>
              <strong>Etykiety.</strong> D, F, A i R wynikają z zakresów ustawionych w formularzu.
              Wspólna granica należy do wcześniejszej klasy: D, potem F, A i R.
              D oznacza wysoki wynik podobieństwa, nie sprawdzenie identyczności faktów.
            </li>
            <li>
              <strong>Scalanie.</strong> Dla każdego zdania przychodzącego wybieramy najlepsze dopasowanie do aktualnego źródła.
              Kopiec ustala kolejność: najpierw D, potem F, Add i na końcu R. W tej samej klasie wygrywa większe podobieństwo.
              D usuwa zdanie z kolejki, F łączy jego fakty ze zdaniem źródła, Add dopisuje osobne zdanie, a R odrzuca je.
              Po fuzji mogą pojawić się nowe D, więc wracają na początek kolejki.
            </li>
            <li>
              <strong>Aktualizacja.</strong> Po F lub Add liczymy ponownie tylko zmieniony albo nowy wiersz względem
              pozostałych zdań. Reszta podobieństw zostaje zapamiętana. Po D i R źródło się nie zmienia.
              W widoku procesu można przejść krok po kroku, cofnąć się lub wybrać operację z historii.
              Nowe losowanie uruchamia przycisk Generuj; tabele pokazują stan początkowy.
            </li>
          </ol>
          <table className="grid summary">
            <caption>Funkcja decyzyjna</caption>
            <thead><tr><th>Podobieństwo</th><th>Decyzja</th></tr></thead>
            <tbody>
              <tr><td>[{cut(settings.duplicateFrom)}; {cut(settings.duplicateTo)}]</td><td>D - usuń jako duplikat</td></tr>
              <tr><td>[{cut(settings.fusionFrom)}; {cut(settings.fusionTo)}]</td><td>F - połącz ze zdaniem źródła</td></tr>
              <tr><td>[{cut(settings.addFrom)}; {cut(settings.addTo)}]</td><td>A - dodaj osobne zdanie</td></tr>
              <tr><td>[{cut(settings.rejectFrom)}; {cut(settings.rejectTo)}]</td><td>R - odrzuć jako nie na temat</td></tr>
            </tbody>
          </table>
        </div>
      </details>
      <section className="play-card" aria-labelledby="play-settings-title">
        <header className="play-heading">
          <h2 id="play-settings-title">1. Ustawienia</h2>
        </header>
        <fieldset className="play-fieldset">
          <legend>Dokumenty</legend>
          <p>A - źródło · B, C… - pozostałe artykuły · X - szum.</p>
          <div className="play-docs-form">
            {settings.docs.map((doc) => (
              <div className="play-doc-row" key={doc.id}>
                <strong>{articleTitle(doc.id)}</strong>
                <Field label="Liczba faktów" min={1} value={doc.facts} onChange={(facts) => patchDoc(doc.id, { facts })} />
                <Field label="Podobieństwo od" step={0.01} min={-1} max={1} value={doc.simFrom} onChange={(simFrom) => patchDoc(doc.id, { simFrom })} />
                <Field label="Podobieństwo do" step={0.01} min={-1} max={1} value={doc.simTo} onChange={(simTo) => patchDoc(doc.id, { simTo })} />
                <Field
                  label="P wstrzyknięcia"
                  step={0.01}
                  min={0}
                  max={1}
                  value={doc.inject}
                  onChange={(inject) => patchDoc(doc.id, { inject })}
                />
                {doc.id === "A" || doc.id === "B" ? <span /> : (
                  <Button onClick={() => patch({ docs: settings.docs.filter((item) => item.id !== doc.id) })}>Usuń</Button>
                )}
              </div>
            ))}
            <div className="play-doc-row">
              <strong>X (szum)</strong>
              <Field label="Liczba faktów" min={1} value={settings.noiseFacts} onChange={(noiseFacts) => patch({ noiseFacts })} />
              <Field label="Podobieństwo od" step={0.01} min={-1} max={1} value={settings.noiseFrom} onChange={(noiseFrom) => patch({ noiseFrom })} />
              <Field label="Podobieństwo do" step={0.01} min={-1} max={1} value={settings.noiseTo} onChange={(noiseTo) => patch({ noiseTo })} />
              <Field label="P wstrzyknięcia" step={0.01} min={0} max={1} value={settings.noiseInject} onChange={(noiseInject) => patch({ noiseInject })} />
            </div>
            <div className="play-actions">
              <Button
                disabled={nextId === null}
                onClick={() => {
                  if (!nextId) return;
                  patch({ docs: [...settings.docs, { id: nextId, facts: 20, simFrom: 1, simTo: 0, inject: 0 }] });
                }}
              >
                + Dodaj artykuł
              </Button>
            </div>
          </div>
        </fieldset>
        <fieldset className="play-fieldset">
          <legend>Okna i zdania</legend>
          <p>Jedno zdanie na okno. Okna przesuwają się o jeden fakt i nie przekraczają granic artykułu.</p>
          <div className="play-fields">
            <Field label="Wielkość okna" min={3} value={settings.window} onChange={(window) => patch({ window: Math.max(3, window) })} />
            <Checkbox checked={settings.randomN} label="n faktów losowo" onChange={() => patch({ randomN: !settings.randomN })} />
            {settings.randomN ? null : (
              <Field
                label="n faktów na zdanie"
                min={2}
                max={nMax}
                value={settings.factsPerSentence}
                onChange={(factsPerSentence) => patch({ factsPerSentence })}
              />
            )}
          </div>
        </fieldset>
        <fieldset className="play-fieldset">
          <legend>Podobieństwo zdań</legend>
          <p>
            Domyślnie: średnia wszystkich par faktów. Best-Match: średnia najlepszych dopasowań dla faktów zdania przychodzącego.
          </p>
          <Checkbox
            checked={settings.bestMatch}
            label="Użyj Best-Match"
            onChange={() => patch({ bestMatch: !settings.bestMatch })}
          />
        </fieldset>
        <fieldset className="play-fieldset">
          <legend>Zakresy decyzji</legend>
          <p>Przy wspólnej granicy lub nakładaniu zakresów pierwszeństwo ma D - F - A - R. Wynik poza zakresami to R.</p>
          <div className="play-ranges">
            {DECISION_RANGES.map((range) => (
              <div className="play-range" key={range.label}>
                <span>{range.label}</span>
                <Field
                  label="od"
                  step={0.01}
                  min={-1}
                  max={1}
                  value={settings[range.from] as number}
                  onChange={(value) => patch({ [range.from]: value })}
                />
                <Field
                  label="do"
                  step={0.01}
                  min={-1}
                  max={1}
                  value={settings[range.to] as number}
                  onChange={(value) => patch({ [range.to]: value })}
                />
              </div>
            ))}
          </div>
        </fieldset>
        <div className="play-actions">
          <Button className="play-generate" onClick={() => {
            const next = generatePlay(settings);
            setSettings(next.settings);
            setWorld(next);
            setLabeled(false);
            setGeneration(current => current + 1);
          }}>Generuj</Button>
        </div>
      </section>
      {world ? (
        <section className="play-card" aria-labelledby="play-tables-title">
          <header className="play-heading">
            <h2 id="play-tables-title">2. Podobieństwa</h2>
            <p>
              {world.bestMatch
                ? "Zdania: Best-Match. Dane początkowe, przed scalaniem."
                : "Zdania: średnia wszystkich par faktów. Dane początkowe, przed scalaniem."}
            </p>
          </header>
          <div className="play-scroll">
            <table className="grid summary play-similarity">
              <caption>Fakty - wiersze: źródło, kolumny: pozostałe artykuły</caption>
              <thead>
                <tr>
                  <th>Y / X</th>
                  {world.otherFacts.map((fact) => <th key={fact.id}>{fact.id}</th>)}
                </tr>
              </thead>
              <tbody>
                {world.sourceFacts.map((fact, row) => (
                  <tr key={fact.id}>
                    <th>{fact.id}</th>
                    {world.factMatrix[row].map((value, column) => (
                      <td key={world.otherFacts[column].id} className="play-cell">{value.toFixed(2)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="play-scroll">
            <table className="grid summary play-similarity">
              <caption>Zdania - wiersze: źródło, kolumny: pozostałe artykuły</caption>
              <thead>
                <tr>
                  <th>Y / X</th>
                  {world.columnSentences.map((sentence) => <th key={sentence.id}>{sentence.text}</th>)}
                </tr>
              </thead>
              <tbody>
                {world.rowSentences.map((sentence, row) => (
                  <tr key={sentence.id}>
                    <th>{sentence.text}</th>
                    {world.sentenceMatrix[row].map((value, column) => (
                      <td key={world.columnSentences[column].id} className="play-cell">
                        {labeled ? <small>{labelSimilarity(value, world.settings)}</small> : null}
                        {value.toFixed(2)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="play-actions">
            <Button onClick={() => setLabeled(!labeled)}>{labeled ? "Ukryj etykiety" : "Pokaż etykiety D / F / A / R"}</Button>
          </div>
        </section>
      ) : <p className="play-empty">Ustaw parametry i kliknij Generuj.</p>}
      {world ? <PlayProcess key={generation} world={world} /> : null}
    </section>
  );
}
