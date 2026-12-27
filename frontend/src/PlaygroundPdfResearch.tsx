import { useMemo, useState } from "react";
import report from "./researchData/playgroundDiverseBenchmark.json";

type Label = "D" | "F" | "A" | "R";
type TopicRow = {
  folder: string;
  sourceIndex: number;
  sourceTitle: string;
  sourceSentences: number;
  otherSentences: number;
  median: number;
  max: number;
  start: Record<Label, number>;
  merge: Record<Label, number>;
  finalSentences: number;
};
type Run = {
  id: string;
  label: string;
  sourceMode: string;
  seed: number;
  topics: TopicRow[];
};

const RUNS = report.runs as Run[];
const LABELS: Label[] = ["D", "F", "A", "R"];
const LABEL_NAME: Record<Label, string> = { D: "D", F: "F", A: "Add", R: "R" };

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sumLabel(rows: TopicRow[], key: "start" | "merge", label: Label): number {
  return rows.reduce((sum, row) => sum + row[key][label], 0);
}

function share(part: number, whole: number): string {
  return `${((100 * part) / whole).toFixed(1)}%`;
}

function summarize(run: Run) {
  const rows = run.topics;
  const incoming = rows.reduce((sum, row) => sum + row.otherSentences, 0);
  return {
    topics: rows.length,
    incoming,
    meanMedian: mean(rows.map((row) => row.median)),
    meanMax: mean(rows.map((row) => row.max)),
    lowestMax: Math.min(...rows.map((row) => row.max)),
    highestMax: Math.max(...rows.map((row) => row.max)),
    topicsAtDuplicate: rows.filter((row) => row.max >= 0.9).length,
    topicsWithMergeD: rows.filter((row) => row.merge.D > 0).length,
    topicsWithMergeF: rows.filter((row) => row.merge.F > 0).length,
    topicsWithMergeR: rows.filter((row) => row.merge.R > 0).length,
    meanSource: mean(rows.map((row) => row.sourceSentences)),
    meanFinal: mean(rows.map((row) => row.finalSentences)),
    start: Object.fromEntries(LABELS.map((label) => [label, sumLabel(rows, "start", label)])) as Record<Label, number>,
    merge: Object.fromEntries(LABELS.map((label) => [label, sumLabel(rows, "merge", label)])) as Record<Label, number>,
  };
}

export default function PlaygroundPdfResearch() {
  const [runId, setRunId] = useState(RUNS[0].id);
  const run = RUNS.find((item) => item.id === runId) ?? RUNS[0];
  const summaries = useMemo(() => RUNS.map((item) => ({ run: item, stats: summarize(item) })), []);
  const current = summaries.find((item) => item.run.id === run.id)?.stats ?? summarize(run);

  return (
    <>
      <header className="research-intro">
        <p className="research-eyebrow">ASK / badania</p>
        <h2 id="research-title" tabIndex={-1}>Playground na PDF-ach DiverseSumm</h2>
        <p>
          To badanie czyta zachowanie playgroundu DiverseSumm na pełnym korpusie.
          Każdy temat ma pięć artykułów. Jeden artykuł jest źródłem, a pozostałe cztery są scalane
          zdaniami według progów D, F, Add i R. Wynik przebiegu zapisuje się jako PDF:
          ustawienia, liczby każdego tematu, średnie i krótki odczyt.
        </p>
        <p>
          Poniżej są dwa pełne przebiegi z 19 grudnia 2026. Oba używają progów startowych playgroundu:
          D od 0,90, F od 0,55, Add od 0,28, R do 0,28. Podobieństwo to cosinus MiniLM na skali od −1 do 1.
          Okno kontekstowe było wyłączone. Pierwszy przebieg losuje źródło ziarnem 1.
          Drugi zawsze bierze artykuł 1. PDF-y tych przebiegów leżą w reports/benchmark.
        </p>
      </header>

      <section className="research-section" aria-labelledby="playground-pdf-question">
        <h3 id="playground-pdf-question">Co sprawdzamy</h3>
        <p>
          Playground klas losuje podobieństwa. Playground DiverseSumm liczy je na prawdziwych zdaniach.
          Dlatego ten blok pyta, jak startowe progi zachowują się na całym DiverseSumm:
          jak wysokie są podobieństwa, która decyzja pada najczęściej i co zostaje w scalonym artykule.
        </p>
        <p>
          PDF przebiegu mówi, ile zdań dostało D, F, Add albo R. Nie zawiera treści scalonego artykułu.
          Żeby ocenić sensowność tekstu, trzeba jeszcze przeczytać artykuł zapisany z pojedynczego scalenia
          w playgroundzie. Liczby poniżej są pierwszym odczytem. Ocena zdań jest następnym krokiem.
        </p>
      </section>

      <section className="research-section" aria-labelledby="playground-pdf-procedure">
        <h3 id="playground-pdf-procedure">Jak powstaje jeden temat</h3>
        <ol className="research-steps">
          <li>
            <p>Źródłem jest wylosowany artykuł albo wskazany numer od 1 do 5. Reszta artykułów tematu wchodzi w całości.</p>
          </li>
          <li>
            <p>Dla każdego zdania z pozostałych artykułów liczone jest najlepsze dopasowanie do aktualnego dokumentu.</p>
          </li>
          <li>
            <p>D pomija zdanie jako powtórzenie. F dokleja je do dopasowanego zdania i liczy embedding od nowa. Add wstawia zdanie zaraz za dopasowaniem. R odrzuca zdanie.</p>
          </li>
          <li>
            <p>Kolejność decyzji jest stała: najpierw D, potem F, potem Add, na końcu R. Po każdej fuzji dokument się zmienia, więc późniejsze zdania widzą już inny tekst.</p>
          </li>
        </ol>
      </section>

      <section className="research-section" aria-labelledby="playground-pdf-results">
        <h3 id="playground-pdf-results">Dwa pełne przebiegi</h3>
        <div className="research-table-scroll" tabIndex={0} role="region" aria-label="Porównanie pełnych przebiegów">
          <table className="grid research-results-table">
            <caption>50 tematów, progi startowe, cosinus samych zdań.</caption>
            <thead>
              <tr>
                <th>Przebieg</th>
                <th>Średnia mediana</th>
                <th>Średnie max</th>
                <th>Tematy z max co najmniej 0,90</th>
                <th>Scalanie D / F / Add / R</th>
                <th>Średnio zdań źródła</th>
                <th>Średnio zdań na końcu</th>
              </tr>
            </thead>
            <tbody>
              {summaries.map(({ run: item, stats }) => (
                <tr key={item.id}>
                  <th>{item.label}</th>
                  <td>{stats.meanMedian.toFixed(3)}</td>
                  <td>{stats.meanMax.toFixed(3)}</td>
                  <td>{stats.topicsAtDuplicate} z {stats.topics}</td>
                  <td>
                    {share(stats.merge.D, stats.incoming)} / {share(stats.merge.F, stats.incoming)} / {share(stats.merge.A, stats.incoming)} / {share(stats.merge.R, stats.incoming)}
                  </td>
                  <td>{stats.meanSource.toFixed(1)}</td>
                  <td>{stats.meanFinal.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Przy losowym źródle weszło {summaries[0].stats.incoming} zdań z pozostałych artykułów.
          Na starcie najlepsze dopasowanie dało D {share(summaries[0].stats.start.D, summaries[0].stats.incoming)},
          F {share(summaries[0].stats.start.F, summaries[0].stats.incoming)},
          Add {share(summaries[0].stats.start.A, summaries[0].stats.incoming)}{" "}
          i R {share(summaries[0].stats.start.R, summaries[0].stats.incoming)}.
          Po scaleniu R spadło do {share(summaries[0].stats.merge.R, summaries[0].stats.incoming)},
          a F wzrosło do {share(summaries[0].stats.merge.F, summaries[0].stats.incoming)}.
          Dokument w trakcie scalania rośnie i zmienia się po fuzji, więc wynik scalania różni się od pierwszego dopasowania.
        </p>
        <p>
          W każdym z 50 tematów najwyższe podobieństwo wyniosło co najmniej {summaries[0].stats.lowestMax.toFixed(3)} przy losowym źródle
          i co najmniej {summaries[1].stats.lowestMax.toFixed(3)} przy artykule 1.
          Próg F od 0,55 został więc osiągnięty w każdym temacie. Fuzja wystąpiła w każdym temacie obu przebiegów.
        </p>
        <p>
          Artykuł 1 jest w tym korpusie dłuższy od pozostałych. Średnio ma 98,1 zdania, artykuł 2 ma 59,5,
          a artykuły 4 i 5 około 40. Wybór artykułu 1 zaczyna scalanie od dłuższego tekstu:
          średnio 98,1 zdania źródła wobec 57,1 przy losowaniu. Udziały decyzji po scaleniu zostają podobne.
        </p>
      </section>

      <section className="research-section" aria-labelledby="playground-pdf-topics">
        <h3 id="playground-pdf-topics">Tematy jednego przebiegu</h3>
        <label className="play-field">
          <span>Przebieg</span>
          <select value={run.id} onChange={(event) => setRunId(event.target.value)}>
            {RUNS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <p>
          {run.label}: średnia mediana {current.meanMedian.toFixed(3)},
          tematy z choć jednym D {current.topicsWithMergeD} z {current.topics},
          z choć jedną fuzją {current.topicsWithMergeF} z {current.topics},
          z choć jednym R {current.topicsWithMergeR} z {current.topics}.
        </p>
        <div className="research-table-scroll" tabIndex={0} role="region" aria-label={`Wyniki tematów: ${run.label}`}>
          <table className="grid research-results-table">
            <caption>Źródło jest numerem artykułu. Kolumny D, F, Add i R liczą decyzje scalania.</caption>
            <thead>
              <tr>
                <th>Temat</th>
                <th>Źródło</th>
                <th>Mediana</th>
                <th>Max</th>
                <th>D</th>
                <th>F</th>
                <th>Add</th>
                <th>R</th>
                <th>Zdania na końcu</th>
              </tr>
            </thead>
            <tbody>
              {run.topics.map((row) => (
                <tr key={row.folder}>
                  <th title={row.sourceTitle}>{row.folder}</th>
                  <td>{row.sourceIndex}</td>
                  <td>{row.median.toFixed(3)}</td>
                  <td>{row.max.toFixed(3)}</td>
                  <td>{row.merge.D}</td>
                  <td>{row.merge.F}</td>
                  <td>{row.merge.A}</td>
                  <td>{row.merge.R}</td>
                  <td>{row.finalSentences}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="research-section" aria-labelledby="playground-pdf-text">
        <h3 id="playground-pdf-text">Jak wygląda scalony tekst</h3>
        <p>
          Trzy tematy zostały scalone osobno, ze źródłem jako artykułem 1 i tymi samymi progami.
          Te przykłady pokazują treść decyzji. Nie zastępują czytania całego artykułu.
        </p>
        <article className="research-experiment">
          <h4>Prawie ten sam cytat, wynik 0,896</h4>
          <p>
            W temacie o Samie Altmanie zdanie źródła zaczyna się od krótkiego dopisku „ABC News”,
            a zdanie z innego artykułu jest tym samym cytatem. Cosinus 0,896 leży tuż pod progiem D 0,90,
            więc playground scala oba zdania. W wyniku zostaje dopisek i powtórzony cytat.
          </p>
          <p lang="en">ABC News “The thing that I try to caution people the most is what we call the 'hallucinations problem,'" Altman said.</p>
          <p lang="en">“The thing that I try to caution people the most is what we call the 'hallucinations problem,'" Altman said.</p>
        </article>
        <article className="research-experiment">
          <h4>Dwa zdania o początku wojny, wynik 0,725</h4>
          <p>
            W temacie o wojnie w Iraku fuzja złączyła zdanie o rozpoczęciu inwazji ze zdaniem o celu misji podanym przez Busha.
            Oba mówią o tym samym początku wojny. Po złączeniu powstaje jedno dłuższe zdanie, a data w obu wersjach różni się o jeden dzień.
          </p>
          <p lang="en">The war began March 19, 2003, with an overwhelming show of American military might, described by the unforgettable phrase “shock and awe.”</p>
          <p lang="en">President George W. Bush called the U.S.-led invasion on March 20, 2003, a mission to free the Iraqi people and root out weapons of mass destruction.</p>
        </article>
        <article className="research-experiment">
          <h4>Ta sama sprawa, dwie strony, wynik 0,784</h4>
          <p>
            W temacie o Tajwanie i Hondurasie fuzja złączyła oświadczenie ministerstwa Tajwanu z reakcją ministerstwa Chin.
            To jedno wydarzenie widziane z dwóch stron. Sklejony tekst zostawia obie wypowiedzi w jednym zdaniu.
          </p>
          <p lang="en">In response, Taiwan’s Foreign Ministry said in a statement that it had actively been conducting bilateral talks with the Honduran government…</p>
          <p lang="en">China’s foreign ministry welcomed the move, saying that it would develop “friendly and cooperative relations” with Honduras.</p>
        </article>
        <div className="research-callout">
          <p>
            W tych trzech scaleniach najdłuższe zdanie miało 3307 znaków w temacie o Altmanie,
            2204 znaki w temacie o Tajwanie i 1693 znaki w temacie o Iraku.
            Kolejne fuzje dokładają tekst do zdania, które już raz zostało złożone.
          </p>
        </div>
      </section>

      <section className="research-section" aria-labelledby="playground-pdf-reading">
        <h3 id="playground-pdf-reading">Pierwszy odczyt</h3>
        <p>
          Na pełnym DiverseSumm startowe progi wpuszczają prawie wszystkie zdania z pozostałych artykułów.
          Przy losowym źródle R zatrzymało 1,3% zdań. Add i F podzieliły resztę prawie po połowie,
          a D objęło 5,4% zdań.
        </p>
        <p>
          Mediana podobieństwa par jest niska, średnio 0,206 przy losowym źródle.
          Najlepsze dopasowanie zdania jest dużo wyższe: średnie maksimum tematu wynosi 0,852.
          Decyzja playgroundu zależy od tego najlepszego dopasowania, nie od mediany całej macierzy.
        </p>
        <p>
          Próg D 0,90 przepuszcza do fuzji cytaty, które różnią się krótkim dopiskiem.
          Próg F 0,55 łączy zdania o tym samym wydarzeniu także wtedy, gdy mówią o nim z dwóch stron
          albo podają bliską, ale inną datę.
        </p>
        <p>
          Losowanie źródła i stały artykuł 1 dają podobny udział decyzji.
          Różni się głównie długość startu, bo artykuł 1 jest w tym korpusie najdłuższy.
        </p>
      </section>

      <section className="research-section" aria-labelledby="playground-pdf-next">
        <h3 id="playground-pdf-next">Co zostaje do przeczytania</h3>
        <p>
          PDF pełnego przebiegu wystarcza do porównania tematów i progów.
          Do oceny sensu artykułu potrzebny jest PDF pojedynczego scalenia, z pełną listą zdań.
          Warto zacząć od tematu, w którym fuzja złożyła bardzo długie zdanie, i od tematu z wieloma decyzjami D.
        </p>
        <p>
          Następny przebieg może powtórzyć te same 50 tematów po zmianie jednego progu,
          na przykład F albo D, i zestawić nowy PDF z tymi dwoma zapisami.
          Osobno zostaje wariant z oknem kontekstowym, previous 0,196, lead 0,614 i next 0,190.
        </p>
        <p className="research-footnote">
          Progi 0,90, 0,55 i 0,28 są punktem startowym playgroundu. Badanie odległości zdań i badanie okien kontekstowych ich nie wyznaczają.
          Etykiety {LABEL_NAME.D}, {LABEL_NAME.F}, {LABEL_NAME.A} i {LABEL_NAME.R} opisują decyzję algorytmu na policzonym podobieństwie.
        </p>
      </section>
    </>
  );
}
