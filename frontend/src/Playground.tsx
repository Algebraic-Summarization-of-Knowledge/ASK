import { useMemo, useState } from "react";
import Button from "./components/Button";
import PlayDiverse from "./PlayDiverse";
import PlayProcess from "./PlayProcess";
import PlaySettingsForm from "./PlaySettingsForm";
import {
  CLASS_PLAY_DEFAULTS,
  SENTENCE_PLAY_DEFAULTS,
  alignmentOf,
  assessPlay,
  intraClass,
  generatePlay,
  labelSimilarity,
  pictureOf,
  rescorePlay,
  runClassExperiments,
  type FactLink,
  type PlayLabel,
  type PlayAssessment,
  type PlaySettings,
  type PlayWorld,
  type TargetPicture,
} from "./playgroundModel";

function cut(value: number): string {
  const text = Number.isInteger(value) ? value.toFixed(0) : String(value);
  return text.replace("-", "−");
}

export default function Playground({ hidden = false }: { hidden?: boolean }) {
  const [view, setView] = useState<"classes" | "diverse" | "sentences">("classes");
  return (
    <section className="panel wide playground" hidden={hidden}>
      <div className="play-sub" role="tablist" aria-label="Rodzaj playgroundu">
        <button type="button" role="tab" aria-selected={view === "classes"} className={view === "classes" ? "is-on" : ""} onClick={() => setView("classes")}>Klasy</button>
        <button type="button" role="tab" aria-selected={view === "diverse"} className={view === "diverse" ? "is-on" : ""} onClick={() => setView("diverse")}>DiverseSumm</button>
        <button type="button" role="tab" aria-selected={view === "sentences"} className={view === "sentences" ? "is-on" : ""} onClick={() => setView("sentences")}>Zdania</button>
      </div>
      {view === "diverse" ? <PlayDiverse /> : null}
      {view === "sentences" ? <ClassPlay defaults={SENTENCE_PLAY_DEFAULTS} heading="Playground zdań" /> : null}
      <div hidden={view !== "classes"}>
        <ClassPlay defaults={CLASS_PLAY_DEFAULTS} heading="Playground symboliczny" />
      </div>
    </section>
  );
}

function ClassPlay({ defaults, heading }: { defaults: PlaySettings; heading: string }) {
  const [settings, setSettings] = useState<PlaySettings>(defaults);
  const [world, setWorld] = useState<PlayWorld | null>(null);
  const [labeled, setLabeled] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [repeats, setRepeats] = useState(100);
  const [repeatNote, setRepeatNote] = useState("");
  const [repeatMeans, setRepeatMeans] = useState<{ label: string; value: string }[]>([]);
  const [repeatBusy, setRepeatBusy] = useState(false);

  async function repeatExperiment() {
    const count = Math.max(1, Math.min(200, Math.round(repeats) || 1));
    setRepeatBusy(true);
    setRepeatMeans([]);
    setRepeatNote(`Liczenie ${count} dokumentów…`);
    await new Promise((resolve) => setTimeout(resolve, 30));
    const report = runClassExperiments(settings, count);
    setRepeatMeans(report.means);
    setRepeatNote("Zapisuję PDF…");
    try {
      const response = await fetch("/api/class-benchmark-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(report),
      });
      if (!response.ok || !response.headers.get("content-type")?.includes("pdf")) {
        const data = await response.json().catch(() => ({}));
        setRepeatNote(typeof data.error === "string" ? data.error : "Średnie są policzone. PDF nie został zapisany.");
        setRepeatBusy(false);
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "ask-klasy.pdf";
      link.click();
      URL.revokeObjectURL(url);
      setRepeatNote("PDF pobrany. Kopia jest w reports/benchmark.");
    } catch {
      setRepeatNote("Średnie są policzone. Brak połączenia z API, PDF nie został zapisany.");
    }
    setRepeatBusy(false);
  }

  function applySettings(next: PlaySettings) {
    if (next.scoreMode !== settings.scoreMode) {
      setWorld((current) => (current ? rescorePlay(current, next.scoreMode) : current));
      setGeneration((current) => current + 1);
    }
    setSettings(next);
  }

  const sentences = settings.sentenceUnits === true;
  return (
    <>
      <header className="play-heading">
        <h2>{heading}</h2>
      </header>
      <details className="play-help">
        <summary>Jak to działa?</summary>
        <div className="play-help-body">
          <ol className="play-process">
            <li>
              <strong>Klasy.</strong> {sentences
                ? "A to zdania pozytywne (AS1, AS2…), źródło artykułu. B to zdania neutralne (BS1…). −A to osobna klasa zdań (XS1…)."
                : "A to fakty pozytywne (AF1, AF2…), źródło artykułu. B to fakty neutralne (BF1…). −A to osobna klasa (XF1…)."}
              {" "}A ma zostać w artykule, B lepiej pominąć, −A ma zniknąć.
            </li>
            <li>
              <strong>{sentences ? "Podobieństwa zdań." : "Podobieństwa faktów."}</strong> Podobieństwo od–do losuje wagę każdej pary różnych {sentences ? "zdań" : "faktów"} w klasie.
              Sąsiedzi i dalej stoją obok i włączają się razem z kształtem z badań.
              Wewnątrz −A sąsiedzi mają własne pole, bazowo 0,47, tak jak w A i w B.
              Pary −A z A albo z B losujemy z zakresu −A i nie schodzą one poniżej 0.
              Pary A z B losujemy z zakresu B.
              Ta sama jednostka ma wagę 1. Raz ustalone wagi nie zmieniają się podczas scalania.
            </li>
            <li>
              {sentences ? (
                <>
                  <strong>Jedno zdanie.</strong> Każda jednostka klasy jest jednym zdaniem. Nie ma okna i nie ma kilku faktów w zdaniu.
                  Zdanie AS1 jest całym zdaniem klasy A o numerze 1.
                </>
              ) : (
                <>
                  <strong>Okna i zdania.</strong> Okno przesuwa się o ustawiony krok. Krok 1 i okno 10 dają zakresy 0–9, 1–10, 2–11.
                  Okno nie wychodzi poza klasę.
                  Z każdego okna powstaje jedno zdanie. Przy włączonym losowaniu ma od 1 do n faktów, więc zdania mają różne długości.
                  Bez losowania każde zdanie ma dokładnie n faktów, o ile tyle mieści się w oknie.
                  Bez powtórzeń każdy fakt jest w zdaniu co najwyżej raz. Z powtórzeniami ten sam fakt może wejść kilka razy.
                  Krótsza klasa tworzy jedno okno.
                </>
              )}
            </li>
            <li>
              <strong>Dwie tabele.</strong> Pierwsza pokazuje wagi {sentences ? "zdań" : "faktów"} A względem {sentences ? "zdań" : "faktów"} B i −A.
              Druga porównuje gotowe zdania. W obu wiersze należą do klasy A, a kolumny do klasy B i klasy −A.
            </li>
            <li>
              <strong>Jak zdanie dostaje jedną liczbę.</strong> {sentences
                ? "Zdanie ma jedną jednostkę, więc wszystkie pary, best-match i skojarzenie dają tę samą wagę."
                : "Wszystkie pary to średnia każdej kombinacji faktów."}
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
              D usuwa zdanie z kolejki, F łączy je ze zdaniem źródła, Add wstawia osobne zdanie zaraz za zdaniem, z którym zostało połączone, a R odrzuca je.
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
          variant="classes"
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
        <section className="play-repeat" aria-labelledby="play-repeat-title">
          <div className="play-repeat-head">
            <h3 id="play-repeat-title">Powtórzenie eksperymentu</h3>
            <p>
              Te same ustawienia, osobno na każdym dokumencie. Przycisk Generuj nie jest potrzebny.
              PDF zaczyna się od ustawień, potem opisuje każdy dokument, a na końcu podaje średnie.
            </p>
          </div>
          <div className="play-repeat-bar">
            <label className="play-field">
              <span>Liczba dokumentów</span>
              <input
                type="number"
                min={1}
                max={200}
                value={repeats}
                onChange={(event) => setRepeats(event.target.value === "" ? 1 : Number(event.target.value))}
              />
            </label>
            <Button onClick={repeatExperiment} disabled={repeatBusy}>Powtórz eksperyment</Button>
          </div>
          {repeatNote ? <p className="play-repeat-note">{repeatNote}</p> : null}
          {repeatMeans.length > 0 ? (
            <dl className="play-repeat-stats">
              {repeatMeans.map((item) => (
                <div key={item.label}>
                  <dt>{item.label}</dt>
                  <dd>{item.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </section>
      </section>
      {world ? (
        <section className="play-card" aria-labelledby="play-tables-title">
          <header className="play-heading">
            <h2 id="play-tables-title">2. Podobieństwa</h2>
          </header>
          <SentenceCatalog world={world} />
          <div className="play-scroll">
            <table className="grid summary play-similarity">
              <caption>{sentences ? "Zdania" : "Fakty"} — wiersze: klasa A, kolumny: klasa B i klasa −A</caption>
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
              <caption>Zdania — wiersze: klasa A, kolumny: klasa B i klasa −A</caption>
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
      {world ? <TargetReadout world={world} /> : null}
      <SimilarityModel settings={settings} world={world} />
    </>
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
  const sentences = world.settings.sentenceUnits === true;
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
          <caption>Klasa B i klasa −A oraz ich najlepsze zdanie klasy A</caption>
          <thead>
            <tr>
              <th>Zdanie</th>
              <th>{sentences ? "Zdanie klasy" : "Fakty"}</th>
              <th>Źródło</th>
              <th>Wynik</th>
              <th>{sentences ? "Dopasowanie zdań" : "Dopasowanie faktów"}</th>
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

function percent(part: number, total: number): string {
  if (total <= 0) return "brak";
  return `${part} z ${total} (${((part / total) * 100).toFixed(0)}%)`;
}

function TargetReadout({ world }: { world: PlayWorld }) {
  const picture: TargetPicture = useMemo(() => pictureOf(world), [world]);
  const display = world.settings.display;
  const sentences = world.settings.sentenceUnits === true;
  const unit = sentences ? "zdań" : "faktów";
  const lines = [
    display.aCoverage ? `Pokrycie zdań klasy A: ${percent(picture.aSentences, picture.sentences)} zdań dokumentu zawiera ${sentences ? "zdanie" : "fakt"} A. ${sentences ? "Zdania" : "Fakty"} A: ${percent(picture.aFacts, picture.aFactsSeen)}.` : "",
    display.bEntered ? `Ile B weszło: ${picture.bFacts} z ${picture.bFactsSeen} ${unit} B obecnych w zdaniach.` : "",
    display.negA ? (picture.negAFacts === 0
      ? (sentences ? "Z klasy −A (X) nie weszło żadne zdanie." : "Z klasy −A (X) nie wszedł żaden fakt.")
      : `Z klasy −A (X) weszło ${picture.negAFacts} z ${picture.negASeen} ${unit}.`) : "",
    display.purity ? `Udział klasy A: ${percent(picture.aFacts, picture.finalFacts)} ${unit} dokumentu.` : "",
  ].filter((line) => line.length > 0);
  if (lines.length === 0) return null;
  return (
    <section className="play-card" aria-labelledby="play-picture-title">
      <header className="play-heading">
        <h2 id="play-picture-title">5. Artykuł docelowy</h2>
      </header>
      <ul className="play-notes">
        {lines.map((line) => <li key={line}>{line}</li>)}
      </ul>
    </section>
  );
}

function SimilarityModel({ settings, world }: { settings: PlaySettings; world: PlayWorld | null }) {
  const classA = settings.docs.find((doc) => doc.id === "A") ?? CLASS_PLAY_DEFAULTS.docs[0];
  const classB = settings.docs.find((doc) => doc.id === "B") ?? CLASS_PLAY_DEFAULTS.docs[1];
  const fromResearch = settings.researchIntra === true;
  const researchNear = Number.isFinite(settings.researchNear) ? settings.researchNear : CLASS_PLAY_DEFAULTS.researchNear;
  const researchFloor = Number.isFinite(settings.researchFloor) ? settings.researchFloor : CLASS_PLAY_DEFAULTS.researchFloor;
  const researchNearB = Number.isFinite(settings.researchNearB) ? settings.researchNearB : CLASS_PLAY_DEFAULTS.researchNearB;
  const researchFloorB = Number.isFinite(settings.researchFloorB) ? settings.researchFloorB : CLASS_PLAY_DEFAULTS.researchFloorB;
  const researchNearX = Number.isFinite(settings.researchNearX) ? settings.researchNearX : CLASS_PLAY_DEFAULTS.researchNearX;
  const researchFloorX = Number.isFinite(settings.researchFloorX) ? settings.researchFloorX : CLASS_PLAY_DEFAULTS.researchFloorX;
  const near = intraClass(true, researchNear, researchFloor, settings.lambda, 1);
  const far = intraClass(true, researchNear, researchFloor, settings.lambda, 8);
  const nearB = intraClass(true, researchNearB, researchFloorB, settings.lambda, 1);
  const nearX = Math.max(0, intraClass(true, researchNearX, researchFloorX, settings.lambda, 1));
  const farX = Math.max(0, intraClass(true, researchNearX, researchFloorX, settings.lambda, 8));
  const sentences = settings.sentenceUnits === true;
  const a1 = sentences ? "AS1" : "AF1";
  const a2 = sentences ? "AS2" : "AF2";
  const b1 = sentences ? "BS1" : "BF1";
  const sampled = world?.factSimilarities.get(JSON.stringify([a1, b1].sort()));
  const sampledA = world?.factSimilarities.get(JSON.stringify([a1, a2].sort()));
  return (
    <section className="play-card" aria-labelledby="play-model-title">
      <header className="play-heading">
        <h2 id="play-model-title">Jak wyglądają podobieństwa w artykule docelowym</h2>
      </header>
      <p>
        W gotowym artykule zostają wagi ustalone przy generowaniu. Scalanie ich nie losuje ponownie.
        {sentences
          ? "Każde zdanie jest jedną jednostką klasy. Jego liczba wobec innego zdania jest wagą tej pary."
          : "Zdanie jest zbiorem faktów, a jego liczba wobec innego zdania powstaje z tych wag wybranym sposobem: średnią wszystkich par, best-match albo skojarzeniem."}
      </p>
      <ul className="play-notes">
        <li>Ta sama jednostka ma wagę 1.</li>
        <li>
          {fromResearch
            ? `W klasie A sąsiedzi mają ${near.toFixed(2)}, a od około 8. pozycji waga zostaje ${far.toFixed(2)}. W klasie B sąsiedzi mają ${nearB.toFixed(2)}. W klasie −A sąsiedzi mają ${nearX.toFixed(2)}, a dalej ${farX.toFixed(2)}. Kształt spadku jest nadwyżką z badań nad poziomem tematu.`
            : `Każda para różnych ${sentences ? "zdań" : "faktów"} klasy A losuje wagę z ${classA.simFrom}…${classA.simTo}${sampledA === undefined ? "" : ` (${a1}–${a2} w tym losowaniu: ${sampledA.toFixed(2)})`}. Klasa B losuje z ${classB.simFrom}…${classB.simTo}. Wewnątrz −A losowanie idzie z zakresu klasy A.`}
        </li>
        <li>
          {sentences ? "Zdanie" : "Fakt"} A i {sentences ? "zdanie" : "fakt"} −A (X) dostają jedną liczbę z zakresu {Math.max(0, settings.noiseFrom)}…{Math.max(0, settings.noiseTo)}.
          Ten sam numer nie oznacza tej samej jednostki, więc para nie dostaje 1 ani wartości ujemnej.
        </li>
        <li>
          {sentences ? "Zdanie" : "Fakt"} A i {sentences ? "zdanie" : "fakt"} B dostają jedną liczbę wylosowaną z zakresu klasy B
          {sampled === undefined ? "." : ` (${a1}–${b1} w tym losowaniu: ${sampled.toFixed(2)}).`}
          {" "}
          {sentences ? "Zdanie" : "Fakt"} B i {sentences ? "zdanie" : "fakt"} −A (X) dostają jedną liczbę z tego samego zakresu −A.
        </li>
        <li>
          Fuzja dokłada {sentences ? "zdanie" : "fakty"} do istniejącego zdania, więc kolejne porównania widzą większy zbiór.
          Add wstawia całe zdanie bezpośrednio za zdaniem, z którym zostało połączone, i nie miesza ich jednostek.
        </li>
      </ul>
    </section>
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
  const sentences = world.settings.sentenceUnits === true;
  return (
    <section className="play-card" aria-labelledby="play-assess-title">
      <header className="play-heading">
        <h2 id="play-assess-title">4. Ocena dokumentu</h2>
        <p>
          Po całym scalaniu. {sentences ? "Nowe zdanie" : "Nowy fakt"} pochodzi z klasy B albo −A i nie było go w klasie A.
          Duplikat to dodane zdanie, które zawiera {sentences ? "zdanie już obecne" : "fakt już obecny"} w źródle.
          Klasa −A to {sentences ? "zdania XS" : "fakty XF"}. Podzbiór to zdanie, którego wszystkie jednostki siedzą w innym zdaniu.
        </p>
      </header>
      <p className="play-status">{report.success ? "Wszystkie cztery warunki spełnione" : "Któryś warunek nie zaszedł"}</p>
      <ul className="play-assess">
        {assessLine(
          report.missing.length === 0,
          sentences ? "Nowe zdania zostały" : "Nowe fakty zostały",
          novel === 0 ? (sentences ? "nie było nowych zdań" : "nie było nowych faktów") : report.missing.length === 0
            ? `${report.kept.length} z ${novel}`
            : `${report.kept.length} z ${novel}, brakuje ${report.missing.join(", ")}`,
        )}
        {assessLine(
          report.copied.length === 0,
          "Duplikaty się nie skopiowały",
          report.copied.length === 0
            ? `żadne dodane zdanie nie powtarza ${sentences ? "zdania" : "faktu"} źródła`
            : report.copied.map((item) => `${item.id} (${item.facts.join(", ")})`).join("; "),
        )}
        {assessLine(
          report.noise.length === 0,
          "Klasa −A odpadła",
          report.noise.length === 0 ? `w dokumencie nie ma ${sentences ? "zdań XS" : "faktów XF"}` : `zostało ${report.noise.join(", ")}`,
        )}
        {assessLine(
          report.redundant.length === 0,
          "Żadne zdanie nie jest podzbiorem innego",
          report.redundant.length === 0
            ? (sentences ? "zdania są niezależne" : "zbiory faktów są niezależne")
            : report.redundant.map((item) => `${item.id} ⊂ ${item.inside}`).join(", "),
        )}
      </ul>
    </section>
  );
}
