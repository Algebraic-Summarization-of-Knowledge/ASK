import { useState } from "react";
import louvreReport from "./researchData/louvreDistance.json";
import InteractiveDistanceChart from "./InteractiveDistanceChart";
import louvrePermutationFigure from "./researchData/louvrePermutation.svg";
import "./sentenceDistance.css";

const number = (value: number) => value.toLocaleString("pl-PL", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

type Props = {
  report?: typeof louvreReport;
  permutationFigureUrl?: string;
  study?: "louvre" | "astronauts";
};

export default function LouvreDistancePilot({ report = louvreReport,
  permutationFigureUrl = louvrePermutationFigure, study = "louvre" }: Props = {}) {
  const control = report.permutation;
  const [distance, setDistance] = useState(1);
  const row = report.distances[distance - 1];
  const pairs = report.pairs.filter(pair => pair.distance === distance).sort((a, b) => a.similarity - b.similarity);
  const examples = pairs.length === 1
    ? [{ label: "Jedyna para", pair: pairs[0] }]
    : [
      { label: "Najniższy wynik", pair: pairs[0] },
      ...(pairs.length > 2 ? [{ label: "Wynik środkowy", pair: pairs[Math.floor((pairs.length - 1) / 2)] }] : []),
      { label: "Najwyższy wynik", pair: pairs[pairs.length - 1] },
    ];

  return (
    <article className="sentence-distance-study">
      <header className="research-intro">
        <p className="research-eyebrow">ASK / badania / pilotaż</p>
        <h2 tabIndex={-1}>Podobieństwo a odległość zdań</h2>
        <p>Sprawdzamy, czy zdania stojące blisko siebie w artykule są bardziej podobne niż zdania odległe.
          Jest to pomiar założenia używanego w generatorze, gdzie podobieństwo maleje wraz z odległością.</p>
      </header>

      <section className="research-section" aria-labelledby="distance-question-title">
        <h3 id="distance-question-title">Pytanie badawcze i hipotezy</h3>
        <p>Czy bliskość pozycji zdań w artykule wiąże się z większym podobieństwem semantycznym?
          Sprawdzamy przede wszystkim, czy średnie podobieństwo bezpośrednich sąsiadów w oryginale
          jest wyższe niż po losowym przestawieniu tych samych zdań.</p>
        <p><strong>H0, model odniesienia:</strong> Przy ustalonej treści artykułu kolejność zdań jest losowa - każda permutacja jest jednakowo prawdopodobna. </p>
        <p><strong>H1:</strong> Oryginalna kolejność zdań wykazuje większe średnie podobieństwo bezpośrednich sąsiadów niż oczekiwane przy losowym uporządkowaniu.
</p>
      </section>

      <section className="research-section" aria-labelledby="distance-source-title">
        <h3 id="distance-source-title">Artykuł i sposób pomiaru</h3>
        <p><a href={report.article.url} target="_blank" rel="noreferrer">{report.article.title}</a>, Associated Press,
           autorzy: {report.article.authors.join(", ")}.</p>
        <p>{study === "astronauts" ? "Analizujemy wstęp i transkrypcję rozmowy z przesłanego PDF-u. Krótkie wypowiedzi i pytania liczymy jako osobne zdania. " : "Analizujemy tekst z przesłanego PDF-u. "} Każde zdanie dostaje osobny embedding MiniLM, bez kontekstu poprzedniego
          i następnego zdania. Podobieństwo to cosinus między wektorami, w zakresie od -1 do 1.</p>
        <p>Odległość 1 oznacza sąsiadów: S1 z S2, S2 z S3 itd.</p><p>Odległość 2: S1 z S3, S2 z S4 itd.
          </p><p>Każdą parę liczymy raz. Pomijamy porównania zdania z samym sobą.</p>
        <p>Statystyką kontroli jest <code>T = suma sim(Si, Si+1) / (n-1)</code>.
          Dla {report.sentenceCount} zdań każda kolejność zawiera {report.sentenceCount - 1} par sąsiadów.
          Ostatniego zdania nie łączymy z pierwszym.</p>
        <dl className="distance-summary">
          <div><dt>Zdania</dt><dd>{report.sentenceCount}</dd></div>
          <div><dt>Unikalne pary</dt><dd>{report.pairCount}</dd></div>
          <div><dt>Średnia dla sąsiadów</dt><dd>{number(report.adjacentMean)}</dd></div>
          <div><dt>Średnia dla odległości ≥ {report.farDistance}</dt><dd>{number(report.farMean)}</dd></div>
        </dl>
      </section>

      <section className="research-section" aria-labelledby="distance-chart-title">
        <h3 id="distance-chart-title">Wyniki według odległości</h3>
        <InteractiveDistanceChart rows={report.distances}
          title={study === "astronauts" ? "Powrót astronautów NASA: podobieństwo zdań" : "Artykuł o Luwrze: podobieństwo zdań"} />
        <p>W tym artykule średnia dla sąsiadów wynosi {number(report.adjacentMean)},
          a dla par oddalonych o co najmniej {report.farDistance} zdań {number(report.farMean)}.
          {report.adjacentMean > report.farMean
            ? " Sąsiedzi są więc średnio bardziej podobni niż ta grupa odległych par."
            : " Sąsiedzi nie mają wyższej średniej niż ta grupa odległych par."}
          {" "}Nie oznacza to, że podobieństwo maleje przy każdym kolejnym odstępie ani że spadek jest liniowy.</p>
      </section>

      <section className="research-section" aria-labelledby="distance-control-title">
        <h3 id="distance-control-title">Kontrola kolejności: tasowanie zdań</h3>
        <p>Wykonano {control.runs} losowych permutacji wszystkich {report.sentenceCount} zdań.
          Treść zdań i podobieństwa między wszystkimi parami zdań pozostały bez zmian. Po każdym tasowaniu obliczono T dla nowych sąsiadów,
          korzystając z zapisanej macierzy cosinusów.</p>
        <p>Kontrola oddziela podobieństwo związane z sąsiedztwem od ogólnego podobieństwa zdań tego samego artykułu.
          Tasowanie nie zmienia zbioru ani rozkładu wszystkich par. Zmienia to, które pary sąsiadują ze sobą.</p>
        <figure className="distance-figure">
          <img src={permutationFigureUrl} alt="Histogram średnich podobieństw sąsiadów z 1000 tasowań. Pionowa linia wskazuje wynik oryginalnej kolejności zdań." />
        </figure>
        <dl className="distance-summary">
          <div><dt>Oryginalna kolejność</dt><dd>{number(control.observed)}</dd></div>
          <div><dt>Średnia po tasowaniu</dt><dd>{number(control.randomMean)}</dd></div>
          <div><dt>Tasowania z wynikiem ≥ oryginał</dt><dd>{control.exceedances} / {control.runs}</dd></div>
        </dl>
        <p>Przy losowym porządku oczekiwana średnia sąsiadów równa jest średniej wszystkich unikalnych par:
          {" "}{number(control.expectedRandomMean)}. Oryginał przewyższa ten punkt odniesienia o
          {" "}{number(control.differenceFromExpected)} jednostki cosinusa.</p>
        <p>{control.exceedances === 0
          ? "Żadna z wylosowanych kolejności nie osiągnęła średniej oryginału."
          : `${control.exceedances} z ${control.runs} losowych kolejności osiągnęło wynik co najmniej taki jak oryginał.`}
        </p>
      </section>

      <section className="research-section" aria-labelledby="distance-pairs-title">
        <h3 id="distance-pairs-title">Konkretne pary</h3>
        <label className="distance-selector" htmlFor="sentence-gap">
          Odległość: {distance} · liczba par: {row.count}
          <input id="sentence-gap" type="range" min={1} max={report.sentenceCount - 1} value={distance}
            onChange={event => setDistance(Number(event.target.value))} />
        </label>
        <p>Średnia: {number(row.mean)} · mediana: {number(row.median)} · zakres: {number(row.min)} do {number(row.max)}.</p>
        <div className="distance-examples">
          {examples.map(({ label, pair }) => (
            <article key={`${pair.i}-${pair.j}`} className="distance-pair">
              <h4>{label} · cosinus {number(pair.similarity)}</h4>
              <dl>
                <div><dt>S{pair.i + 1}</dt><dd lang="en">{report.sentences[pair.i]}</dd></div>
                <div><dt>S{pair.j + 1}</dt><dd lang="en">{report.sentences[pair.j]}</dd></div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      <details className="distance-details">
        <summary>Pełna tabela wyników</summary>
        <div className="research-table-scroll" tabIndex={0} role="region" aria-label="Statystyki podobieństw dla każdej odległości">
          <table className="grid research-results-table">
            <thead><tr><th>Odległość</th><th>Pary</th><th>Średnia</th><th>Mediana</th><th>Odch. std.</th><th>Q25</th><th>Q75</th><th>Min.</th><th>Maks.</th></tr></thead>
            <tbody>{report.distances.map(item => (
              <tr key={item.distance}><th>{item.distance}</th><td>{item.count}</td>
                {[item.mean, item.median, item.std, item.q25, item.q75, item.min, item.max].map((value, index) => <td key={index}>{number(value)}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </details>
      <details className="distance-details">
        <summary>Lista zdań użytych w badaniu ({report.sentenceCount})</summary>
        <ol className="distance-sentences">{report.sentences.map((sentence, index) => <li key={index} lang="en">{sentence}</li>)}</ol>
      </details>
    </article>
  );
}
