import { useMemo, useState } from "react";
import Button from "./components/Button";
import PlayProcess from "./PlayProcess";
import PlaySettingsForm from "./PlaySettingsForm";
import {
  PLAY_DEFAULTS,
  alignmentOf,
  assessPlay,
  generatePlay,
  labelSimilarity,
  rescorePlay,
  type FactLink,
  type PlayLabel,
  type PlayAssessment,
  type PlaySettings,
  type PlayWorld,
} from "./playgroundModel";

function cut(value: number): string {
  const text = Number.isInteger(value) ? value.toFixed(0) : String(value);
  return text.replace("-", "−");
}

export default function Playground({ hidden = false }: { hidden?: boolean }) {
  const [settings, setSettings] = useState<PlaySettings>(PLAY_DEFAULTS);
  const [world, setWorld] = useState<PlayWorld | null>(null);
  const [labeled, setLabeled] = useState(false);
  const [generation, setGeneration] = useState(0);

  function applySettings(next: PlaySettings) {
    if (next.scoreMode !== settings.scoreMode) {
      setWorld((current) => (current ? rescorePlay(current, next.scoreMode) : current));
      setGeneration((current) => current + 1);
    }
    setSettings(next);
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
              <strong>Jak zdanie dostaje jedną liczbę.</strong> Wszystkie pary to średnia każdej kombinacji faktów.
              Tę samą liczbę daje średnia po wszystkich permutacjach dopasowań.
              Best-Match dla każdego faktu przychodzącego bierze tylko maksimum i te maksima uśrednia.
              Ten sam fakt źródła może wygrać kilka razy, więc jedno trafienie podbija całe zdanie, często aż do D.
              Skojarzenie zostawia najlepszą permutację, w której każdy fakt pada co najwyżej raz.
            </li>
            <li>
              <strong>Etykiety.</strong> D, F, A i R wynikają z zakresów ustawionych w formularzu.
              Wspólna granica należy do wcześniejszej klasy: D, potem F, A i R.
              D oznacza wysoki wynik podobieństwa, nie sprawdzenie identyczności faktów.
            </li>
            <li>
              <strong>Scalanie.</strong> Dla każdego zdania przychodzącego wybieramy najlepsze dopasowanie do aktualnego źródła.
              Kopiec ustala kolejność: najpierw D, potem F, Add i na końcu R. W tej samej klasie wygrywa większe podobieństwo.
              D usuwa zdanie z kolejki, F łączy jego fakty ze zdaniem źródła, Add wstawia osobne zdanie zaraz za zdaniem, z którym zostało połączone, a R odrzuca je.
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
        <PlaySettingsForm
          settings={settings}
          onChange={applySettings}
          scoreNote="Zmiana sposobu przelicza już wylosowane zdania i nie losuje świata od nowa."
        />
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
          </header>
          <SentenceCatalog world={world} />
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
      {world ? <DocumentAssessment world={world} /> : null}
    </section>
  );
}

function AlignmentText({ links }: { links: FactLink[] }) {
  if (links.length === 0) return <span className="play-muted">każda para</span>;
  const counts = new Map<string, number>();
  for (const link of links) counts.set(link.source, (counts.get(link.source) ?? 0) + 1);
  return links.map((link, index) => (
    <span key={`${link.incoming}-${index}`}>
      {index > 0 ? ", " : null}
      {link.incoming}
      {" → "}
      {(counts.get(link.source) ?? 0) > 1 ? <strong className="play-reused">{link.source}</strong> : link.source}
    </span>
  ));
}

function SentenceCatalog({ world }: { world: PlayWorld }) {
  const calls = world.columnSentences.map((sentence, column) => {
    let rowIndex = 0;
    for (let row = 1; row < world.rowSentences.length; row += 1) {
      const sim = world.sentenceMatrix[row][column];
      const best = world.sentenceMatrix[rowIndex][column];
      if (sim > best || (sim === best && world.rowSentences[row].id.localeCompare(world.rowSentences[rowIndex].id) < 0)) {
        rowIndex = row;
      }
    }
    const target = world.rowSentences[rowIndex];
    const sim = target ? world.sentenceMatrix[rowIndex][column] : 0;
    return {
      sentence,
      target,
      sim,
      label: (target ? labelSimilarity(sim, world.settings) : "R") as PlayLabel,
      links: target ? alignmentOf(world, target, sentence) : [],
    };
  });
  const counts: Record<PlayLabel, number> = { D: 0, F: 0, A: 0, R: 0 };
  for (const call of calls) counts[call.label] += 1;

  return (
    <div className="play-catalog">
      <h3>Jak wyglądają zdania</h3>
      <p className="play-status">
        Przychodzące: D {counts.D} · F {counts.F} · A {counts.A} · R {counts.R}
        {world.scoreMode === "best" ? <span> pogrubiony fakt źródła wygrał więcej niż raz</span> : null}
      </p>
      <h4>Źródło</h4>
      <ul className="play-sentence-list">
        {world.rowSentences.map((sentence) => (
          <li key={sentence.id}>
            <strong>{sentence.id}</strong>
            <span>{sentence.text}</span>
          </li>
        ))}
      </ul>
      <div className="play-scroll">
        <table className="grid summary play-sentences">
          <caption>Pozostałe artykuły i ich najlepsze zdanie źródła</caption>
          <thead>
            <tr>
              <th>Zdanie</th>
              <th>Fakty</th>
              <th>Źródło</th>
              <th>Wynik</th>
              <th>Dopasowanie faktów</th>
            </tr>
          </thead>
          <tbody>
            {calls.map((call) => (
              <tr key={call.sentence.id}>
                <th>{call.sentence.id}</th>
                <td>{call.sentence.text}</td>
                <td>{call.target ? `${call.target.id}: ${call.target.text}` : "—"}</td>
                <td>{call.label} {call.sim.toFixed(2).replace("-", "−")}</td>
                <td><AlignmentText links={call.links} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function assessLine(ok: boolean, title: string, detail: string) {
  return (
    <li key={title}>
      <b>{ok ? "tak" : "nie"}</b>
      <span>
        {title}. {detail}
      </span>
    </li>
  );
}

function DocumentAssessment({ world }: { world: PlayWorld }) {
  const report: PlayAssessment = useMemo(() => assessPlay(world), [world]);
  const novel = report.kept.length + report.missing.length;
  return (
    <section className="play-card" aria-labelledby="play-assess-title">
      <header className="play-heading">
        <h2 id="play-assess-title">4. Ocena dokumentu</h2>
        <p>
          Po całym scalaniu. Nowy fakt pochodzi z innego artykułu i nie było go w źródle.
          Duplikat to dodane zdanie, które zawiera fakt już obecny w źródle.
          Szum to fakt X. Podzbiór to zdanie, którego wszystkie fakty siedzą w innym zdaniu.
        </p>
      </header>
      <p className="play-status">{report.success ? "Wszystkie cztery warunki spełnione" : "Któryś warunek nie zaszedł"}</p>
      <ul className="play-assess">
        {assessLine(
          report.missing.length === 0,
          "Nowe fakty zostały",
          novel === 0 ? "nie było nowych faktów" : report.missing.length === 0
            ? `${report.kept.length} z ${novel}`
            : `${report.kept.length} z ${novel}, brakuje ${report.missing.join(", ")}`,
        )}
        {assessLine(
          report.copied.length === 0,
          "Duplikaty się nie skopiowały",
          report.copied.length === 0
            ? "żadne dodane zdanie nie powtarza faktu źródła"
            : report.copied.map((item) => `${item.id} (${item.facts.join(", ")})`).join("; "),
        )}
        {assessLine(
          report.noise.length === 0,
          "Szum odpadł",
          report.noise.length === 0 ? "w dokumencie nie ma faktów X" : `zostało ${report.noise.join(", ")}`,
        )}
        {assessLine(
          report.redundant.length === 0,
          "Żadne zdanie nie jest podzbiorem innego",
          report.redundant.length === 0
            ? "zbiory faktów są niezależne"
            : report.redundant.map((item) => `${item.id} ⊂ ${item.inside}`).join(", "),
        )}
      </ul>
    </section>
  );
}
