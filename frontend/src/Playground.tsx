import { useState } from "react";
import Button from "./components/Button";
import Checkbox from "./components/Checkbox";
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
  if (id === "A") return "A (Source)";
  return `${id} (other)`;
}

export default function Playground({ hidden = false }: { hidden?: boolean }) {
  const [settings, setSettings] = useState<PlaySettings>(PLAY_DEFAULTS);
  const [world, setWorld] = useState<PlayWorld | null>(null);
  const [labeled, setLabeled] = useState(false);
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
        <p>Fakty w artykułach, okna wewnątrz artykułu, zdania złożone z n faktów i dwie tabele podobieństw.</p>
      </header>
      <details className="play-help">
        <summary>Wyjaśnienie procesu i decyzji D / F / A / R</summary>
        <div className="play-help-body">
          <ol className="play-process">
            <li>
              <strong>Fakty.</strong> A jest źródłem (AF1, AF2, …). B, C i kolejne artykuły są na temat.
              X jest szumem (XF1, …) i ma wpaść w Redundant, żeby dało się sprawdzić, czy śmieci zostają poza dokumentem wyjściowym.
            </li>
            <li>
              <strong>Pierwsza tabela.</strong> Wiersze to fakty A, kolumny to fakty reszty.
              Para A z artykułem na temat jest losowana z zakresu tego artykułu, bazowo od 1 do 0.
              Para ze szumem jest losowana z zakresu szumu, bazowo od 0 do −1.
              Wewnątrz jednego artykułu podobieństwo spada wraz z odległością indeksów: przy odległości 0 jest wartość „od”, na końcu listy wartość „do”.
              Ten sam fakt ma wagę 1.
            </li>
            <li>
              <strong>Okna.</strong> Okno ma zadaną długość i przesuwa się o jeden fakt.
              Kończy się na ostatnim fakcie artykułu. Okno nie przechodzi do następnego artykułu.
              Gdy faktów jest mniej niż okno, cały artykuł jest jednym oknem.
            </li>
            <li>
              <strong>Zdania.</strong> Z każdego okna losujemy n faktów i składamy z nich zdanie, na przykład AF2 + AF5 + AF7.
              n jest co najmniej 2 i co najwyżej długość okna minus 1. Przy zaznaczonym „losowo” n wpada w ten zakres przy każdym oknie.
            </li>
            <li>
              <strong>Wstrzyknięcie.</strong> Przy A prawdopodobieństwo mówi, czy fakt źródła trafia do każdego artykułu other.
              Przy other, czy fakt tego artykułu trafia do A i do pozostałych other.
              Przy szumie, czy fakt X trafia do A i do other. Kopia zostaje w macierzystym artykule i dokłada się do listy celu, więc okno może ją wylosować.
            </li>
            <li>
              <strong>Druga tabela.</strong> Wiersze to zdania źródła, kolumny to zdania reszty artykułów, razem z szumem.
              Średnia dodaje podobieństwa wszystkich par faktów i dzieli przez ich liczbę. Jedna mocna para ginie wtedy wśród słabych i zdanie spada do Add albo Redundant.
              Najlepsze dopasowanie bierze, dla każdego faktu zdania z kolumny, tylko maksimum wobec zdania z wiersza i uśrednia te maksima. Wspólny fakt podbija wynik, a szum nadal go obniża.
            </li>
            <li>
              <strong>Etykiety.</strong> Przycisk nakłada na komórki drugiej tabeli D, F, A albo R. Wspólny koniec zakresu należy do wcześniejszej klasy: D, potem F, potem A, potem R.
            </li>
          </ol>
          <table className="grid summary">
            <caption>Funkcja decyzyjna</caption>
            <thead><tr><th>Podobieństwo</th><th>Decyzja</th></tr></thead>
            <tbody>
              <tr><td>[{cut(settings.duplicateFrom)}; {cut(settings.duplicateTo)}]</td><td>D - duplicate</td></tr>
              <tr><td>[{cut(settings.fusionFrom)}; {cut(settings.fusionTo)}]</td><td>F - fusion</td></tr>
              <tr><td>[{cut(settings.addFrom)}; {cut(settings.addTo)}]</td><td>A - add</td></tr>
              <tr><td>[{cut(settings.rejectFrom)}; {cut(settings.rejectTo)}]</td><td>R - redundant, nie na temat</td></tr>
            </tbody>
          </table>
        </div>
      </details>
      <section className="play-card" aria-labelledby="play-settings-title">
        <header className="play-heading">
          <h2 id="play-settings-title">1. Ustawienia</h2>
          <p>Zmiany pól wchodzą po kolejnym Generuj.</p>
        </header>
        <fieldset className="play-fieldset">
          <legend>Dokumenty</legend>
          <p>
            A jest źródłem. B i kolejne artykuły są na temat. X jest szumem.
            Zakres jest przedziałem losowania par między A i tym artykułem oraz spadkiem podobieństwa wewnątrz artykułu.
            Bazowo artykuł na temat ma od 1 do 0, szum od 0 do −1. Prawdopodobieństwo wstrzyknięcia jest bazowo 0.
          </p>
          <div className="play-docs-form">
            {settings.docs.map((doc) => (
              <div className="play-doc-row" key={doc.id}>
                <strong>{articleTitle(doc.id)}</strong>
                <Field label="Liczba faktów" min={1} value={doc.facts} onChange={(facts) => patchDoc(doc.id, { facts })} />
                <Field label="Podobieństwo od" step={0.01} min={-1} max={1} value={doc.simFrom} onChange={(simFrom) => patchDoc(doc.id, { simFrom })} />
                <Field label="Podobieństwo do" step={0.01} min={-1} max={1} value={doc.simTo} onChange={(simTo) => patchDoc(doc.id, { simTo })} />
                <Field
                  label={doc.id === "A" ? "P wstrzyknięcia do other" : "P wstrzyknięcia"}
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
            <div className="play-doc-row">
              <strong>X (szum)</strong>
              <Field label="Liczba faktów" min={1} value={settings.noiseFacts} onChange={(noiseFacts) => patch({ noiseFacts })} />
              <Field label="Podobieństwo losowane od" step={0.01} min={-1} max={1} value={settings.noiseFrom} onChange={(noiseFrom) => patch({ noiseFrom })} />
              <Field label="do" step={0.01} min={-1} max={1} value={settings.noiseTo} onChange={(noiseTo) => patch({ noiseTo })} />
              <Field label="P wstrzyknięcia" step={0.01} min={0} max={1} value={settings.noiseInject} onChange={(noiseInject) => patch({ noiseInject })} />
            </div>
          </div>
        </fieldset>
        <fieldset className="play-fieldset">
          <legend>Okna i zdania</legend>
          <p>Z każdego okna powstaje jedno zdanie. Przy odznaczonym „losowo” n jest stałe i nie większe niż wielkość okna minus 1.</p>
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
          <legend>Druga tabela</legend>
          <p>
            Średnia bierze każdą parę faktów między zdaniami. Najlepsze dopasowanie zostawia mniej par: po jednym maksimum na fakt zdania z kolumny.
          </p>
          <Checkbox
            checked={settings.bestMatch}
            label="Najlepsze dopasowanie zamiast średniej wszystkich par"
            onChange={() => patch({ bestMatch: !settings.bestMatch })}
          />
        </fieldset>
        <fieldset className="play-fieldset">
          <legend>Zakresy decyzji</legend>
          <p>Bazowo duplikat 0,9–1, fuzja 0,5–0,9, add 0,1–0,5, redundant −1–0,1. Gdy zakresy nachodzą na siebie, wygrywa wcześniejsza: D, potem F, potem A, potem R. Liczba poza wszystkimi zakresami jest R. Jeśli od jest większe niż do, Generuj zamienia końce.</p>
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
          }}>Generuj</Button>
        </div>
      </section>
      {world ? (
        <section className="play-card" aria-labelledby="play-tables-title">
          <header className="play-heading">
            <h2 id="play-tables-title">2. Tabele</h2>
            <p>
              {world.bestMatch
                ? "Druga tabela jest ze średniej najlepszych dopasowań."
                : "Druga tabela jest ze średniej wszystkich par faktów."}
            </p>
          </header>
          <div className="play-scroll">
            <table className="grid summary play-similarity">
              <caption>Fakty. Y to A, X to reszta artykułów.</caption>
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
          <div className="play-actions">
            <Button onClick={() => setLabeled(true)}>Etykiety</Button>
          </div>
          <div className="play-scroll">
            <table className="grid summary play-similarity">
              <caption>Zdania. Y to zdania źródła, X to zdania reszty artykułów.</caption>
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
        </section>
      ) : <p className="play-empty">Ustaw parametry i kliknij Generuj.</p>}
    </section>
  );
}
