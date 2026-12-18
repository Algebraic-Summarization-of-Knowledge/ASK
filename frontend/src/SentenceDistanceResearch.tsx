import { useEffect, useState } from "react";
import cohort from "./researchData/diverseLengthDistance.json";
import astronautsReport from "./researchData/astronautsDistance.json";
import astronautsPermutationFigure from "./researchData/astronautsPermutation.svg";
import InteractiveDistanceChart from "./InteractiveDistanceChart";
import LouvreDistancePilot from "./LouvreDistancePilot";
import "./sentenceDistance.css";

type Gap = { distance: number; count: number; mean: number; median: number; q25: number; q75: number; min: number; max: number };
type ArticleReport = {
  id: string; title: string; sentences: string[]; sentenceCount: number; pairCount: number;
  adjacentMean: number; farMean: number; farDistance: number; similarities: number[];
  distances: Gap[]; truncatedSentenceCount: number;
  permutation: { observed: number; expectedRandomMean: number; differenceFromExpected: number; runs: number; exceedances: number };
};
const number = (value: number) => value.toLocaleString("pl-PL", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const integer = (value: number) => value.toLocaleString("pl-PL");
const assets = `${import.meta.env.BASE_URL}research/sentence-distance/`;

function ArticleDetails({ report }: { report: ArticleReport }) {
  const [distance, setDistance] = useState(1);
  const row = report.distances[distance - 1];
  // Packed upper triangle: rows i=0..n-2, columns j=i+1..n-1.
  const pairs = Array.from({ length: report.sentenceCount - distance }, (_, i) => {
    const j = i + distance;
    const offset = i * (2 * report.sentenceCount - i - 1) / 2 + j - i - 1;
    return { i, j, similarity: report.similarities[offset] };
  }).sort((a, b) => a.similarity - b.similarity);
  const indexes = [...new Set([0, Math.floor((pairs.length - 1) / 2), pairs.length - 1])];
  return <div className="distance-article-details">
    <h4>{report.title}</h4>
    <dl className="distance-summary">
      <div><dt>Zdania</dt><dd>{report.sentenceCount}</dd></div>
      <div><dt>Unikalne pary</dt><dd>{integer(report.pairCount)}</dd></div>
      <div><dt>Średnia dla sąsiadów</dt><dd>{number(report.adjacentMean)}</dd></div>
      <div><dt>Średnia wszystkich par</dt><dd>{number(report.permutation.expectedRandomMean)}</dd></div>
    </dl>
    <p>Oryginalna kolejność różni się od oczekiwanej średniej losowej o {number(report.permutation.differenceFromExpected)}.
      Dla par oddalonych o co najmniej {report.farDistance} zdań średnia wynosi {number(report.farMean)}.</p>
    <InteractiveDistanceChart rows={report.distances} title="Podobieństwo zdań wybranego artykułu" />
    <label className="distance-selector" htmlFor="sentence-gap">
      Odległość: {distance}. Liczba par: {row.count}.
      <input id="sentence-gap" type="range" min={1} max={report.sentenceCount - 1} value={distance}
        onChange={event => setDistance(Number(event.target.value))} />
    </label>
    <p>Średnia: {number(row.mean)}. Mediana: {number(row.median)}. Zakres: {number(row.min)} do {number(row.max)}.</p>
    <div className="distance-examples">{indexes.map((index, position) => {
      const pair = pairs[index];
      const label = pairs.length === 1 ? "Jedyna para" : position === 0 ? "Najniższy wynik" : index === pairs.length - 1 ? "Najwyższy wynik" : "Wynik środkowy";
      return <article className="distance-pair" key={index}>
        <h4>{label}: cosinus {number(pair.similarity)}</h4>
        <dl><div><dt>S{pair.i + 1}</dt><dd lang="en">{report.sentences[pair.i]}</dd></div>
          <div><dt>S{pair.j + 1}</dt><dd lang="en">{report.sentences[pair.j]}</dd></div></dl>
      </article>;
    })}</div>
    <p>W {report.permutation.runs} tasowaniach {report.permutation.exceedances} wyników osiągnęło co najmniej średnią oryginału.
    </p>
    {report.truncatedSentenceCount > 0 && <p>Model skrócił {report.truncatedSentenceCount} zdań przekraczających limit tokenów. Sprawdź je na liście poniżej.</p>}
    <details className="distance-details"><summary>Zdania użyte w badaniu ({report.sentenceCount})</summary>
      <ol className="distance-sentences">{report.sentences.map((sentence, i) => <li key={i} lang="en">{sentence}</li>)}</ol>
    </details>
  </div>;
}

export default function SentenceDistanceResearch() {
  const [view, setView] = useState("cohort");
  const corpus = cohort;
  const control = corpus.aggregate;
  const [selectedId, setSelectedId] = useState(corpus.articles[0].id);
  const [loaded, setLoaded] = useState<ArticleReport | null>(null);
  const [error, setError] = useState("");
  const effectiveId = corpus.articles.some(a => a.id === selectedId) ? selectedId : corpus.articles[0].id;
  useEffect(() => {
    if (view !== "cohort") return;
    const abort = new AbortController();
    setError("");
    fetch(`${assets}${effectiveId}.json`, { signal: abort.signal })
      .then(response => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
      .then((result: ArticleReport) => {
        if (result.id !== effectiveId || result.similarities.length !== result.pairCount) throw new Error("Nieprawidłowy plik wyników");
        setLoaded(result);
      })
      .catch((reason: unknown) => { if (!abort.signal.aborted) setError(`Nie udało się odczytać wyników artykułu: ${String(reason)}`); });
    return () => abort.abort();
  }, [effectiveId, view]);

  return <article className="sentence-distance-study">
    <header className="research-intro">
      <p className="research-eyebrow">ASK / badania</p>
      <h2 tabIndex={-1}>Podobieństwo a odległość zdań</h2>
      <p>Sprawdzamy, czy zdania stojące blisko siebie w artykule są bardziej podobne niż zdania odległe.
        Badanie korzysta z lokalnego DiverseSumm. Artykuły AP z przesłanych PDF-ów są osobnymi przykładami.</p>
      <label className="distance-selector">Zakres badania
        <select value={view} onChange={event => setView(event.target.value)}>
          <option value="cohort">DiverseSumm: {cohort.selection.minSentences}-{cohort.selection.maxSentences} zdań ({cohort.articleCount} artykułów)</option>
          <option value="pilot">Pilotaż: artykuł AP o Luwrze</option>
          <option value="astronauts">AP: powrót astronautów NASA</option>
        </select>
      </label>
    </header>
    {view === "pilot" ? <LouvreDistancePilot key="louvre" /> : view === "astronauts"
      ? <LouvreDistancePilot key="astronauts" report={astronautsReport} permutationFigureUrl={astronautsPermutationFigure} study="astronauts" /> : <>
      <section className="research-section">
        <h3>Pytanie badawcze i hipotezy</h3>
        <p>Czy w oryginalnej kolejności zdań średnie podobieństwo bezpośrednich sąsiadów jest wyższe niż po losowym przestawieniu zdań?</p>
        <p><strong>H0, model odniesienia:</strong> Przy ustalonej treści każdego artykułu kolejność jego zdań jest losowa.
          Każda permutacja jest jednakowo prawdopodobna; kolejności losujemy niezależnie między artykułami.</p>
        <p><strong>H1:</strong> Średnie podobieństwo sąsiadów, uśrednione po artykułach, jest wyższe w oryginalnej kolejności niż przy losowym uporządkowaniu.</p>
      </section>
      <section className="research-section">
        <h3>Dane i sposób pomiaru</h3>
        <p>Z lokalnego DiverseSumm wybieramy artykuły mające od {cohort.selection.minSentences} do {cohort.selection.maxSentences} zdań:
          {" "}{corpus.articleCount} tekstów w {corpus.topicCount} grupach tematycznych.
          Kryterium dotyczy długości, bez wybierania według podobieństw. Tekstów nie skracamy.</p>
        <p>Każde zdanie dostaje osobny embedding MiniLM, bez kontekstu poprzedniego i następnego zdania.
          Liczymy cosinus dla każdej pary zdań wewnątrz tego samego artykułu, raz, bez porównania zdania z samym sobą.</p>
        <p>Odległość 1: S1 z S2, S2 z S3 itd. Odległość 2: S1 z S3, S2 z S4 itd.
          Ostatniego zdania nie łączymy z pierwszym. T to średnia podobieństw n-1 par sąsiadów w danym tekście.</p>
        <dl className="distance-summary">
          <div><dt>Artykuły</dt><dd>{corpus.articleCount}</dd></div><div><dt>Grupy tematyczne</dt><dd>{corpus.topicCount}</dd></div>
          <div><dt>Zdania</dt><dd>{integer(corpus.sentenceCount)}</dd></div><div><dt>Pary wewnątrz artykułów</dt><dd>{integer(corpus.pairCount)}</dd></div>
        </dl>
      </section>
      <section className="research-section">
        <h3>Wyniki według odległości</h3>
        <InteractiveDistanceChart key={view} rows={corpus.distances.filter(row => row.distance <= corpus.plotMaxDistance)}
          title={`DiverseSumm: artykuły o długości ${cohort.selection.minSentences}-${cohort.selection.maxSentences} zdań`} />
        <p>Najpierw liczymy średnią dla danej odległości osobno w każdym artykule, potem średnią z tych wyników.
          Każdy artykuł ma taką samą wagę. Pasmo pokazuje 25.-75. percentyl średnich artykułów, nie przedział ufności.</p>
        <p>Na każdej odległości od 1 do {corpus.plotMaxDistance} uwzględniamy te same {corpus.articleCount} artykułów.
          Kończymy na długości najkrótszego tekstu minus 1. Maleje liczba par wewnątrz tekstów, ale liczba artykułów pozostaje stała.
          Wykres nadal nie dowodzi liniowego ani monotonicznego spadku.</p>

      </section>
      <section className="research-section">
        <h3>Kontrola kolejności: tasowanie zdań</h3>
        <p>Tasujemy zdania, żeby sprawdzić, czy sąsiedzi są bardziej podobni dzięki ich kolejności,
          czy po prostu dlatego, że wszystkie zdania dotyczą tego samego tematu.
          Po losowym przestawieniu temat i treść artykułu pozostają takie same, ale inne zdania trafiają obok siebie.
          Jeśli średnie podobieństwo sąsiadów w oryginale jest wyższe niż w losowych kolejnościach,
          wskazuje to na związek sąsiedztwa z podobieństwem zdań.</p>
        <p>W każdym artykule wykonano {corpus.permutations} tasowań. Treść zdań i podobieństwa między wszystkimi parami zdań pozostały bez zmian.
          Po każdym tasowaniu wybieramy nowych sąsiadów z tej samej macierzy podobieństw.</p>
        <p>Wynik zbiorczy to średnia T po artykułach, z równą wagą każdego tekstu.
          Jedna próba kontrolna tasuje każdy artykuł osobno i ponownie liczy tę średnią.</p>
        <figure className="distance-figure"><img src={`${import.meta.env.BASE_URL}research/sentence-distance-cohort/permutation.svg`} alt="Histogram średnich po artykułach przy losowych kolejnościach i wynik oryginalnych kolejności" />
        </figure>
        <dl className="distance-summary">
          <div><dt>Średnia dla sąsiadów w oryginale</dt><dd>{number(control.observed)}</dd></div>
          <div><dt>Oczekiwana średnia przy tasowaniu</dt><dd>{number(control.expectedRandomMean)}</dd></div>
          <div><dt>Różnica</dt><dd>{number(control.differenceFromExpected)}</dd></div>
        </dl>
        <p>W {control.positiveEffectArticles} z {corpus.articleCount} artykułów sąsiedzi mają wyższą średnią niż oczekiwana przy losowej kolejności.
          </p>
        <p>{control.exceedances} z {control.runs} prób kontrolnych osiągnęło wynik co najmniej taki jak oryginał.
        </p>
        <h4>Wniosek dotyczący hipotez</h4>
        <p>{control.observed > control.expectedRandomMean && control.pMonteCarlo <= 0.05
          ? "Wyniki wspierają H1: w badanej puli artykułów zdania sąsiadujące w oryginalnej kolejności wykazują większe średnie podobieństwo semantyczne niż przy losowym uporządkowaniu zdań."
          : "Wyniki nie dają wystarczających podstaw do odrzucenia H0 na rzecz H1. Nie oznacza to potwierdzenia H0."}</p>
        <p>Wniosek dotyczy badanej puli i bezpośrednich sąsiadów. Nie dowodzi, że podobieństwo maleje liniowo wraz z odległością.</p>
      </section>
      <section className="research-section">
        <h3>Sprawdzanie konkretnych artykułów</h3>
        <label className="distance-article-selector">Artykuł
          <select value={effectiveId} onChange={event => setSelectedId(event.target.value)}>
            {corpus.articles.map((a, index) => <option key={a.id} value={a.id}>{index + 1}. {a.title} ({a.sentenceCount} zdań)</option>)}
          </select>
        </label>
        {error ? <p role="alert">{error}</p> : loaded?.id === effectiveId
          ? <ArticleDetails key={loaded.id} report={loaded} /> : <p role="status">Wczytywanie artykułu...</p>}
      </section>
      <section className="research-section">
        <h3>Co z tego wynika dla generatora</h3>
        <p>Porównanie z tasowaniem sprawdza, czy sąsiedztwo wiąże się z większym podobieństwem.
          Nie wybiera jeszcze funkcji zaniku. Następny krok to porównanie modelu stałego, liniowego i wykładniczego
          na osobnych grupach tematycznych do dopasowania i oceny.</p>
        <p>To analiza eksploracyjna. Pary współdzielą zdania, więc nie traktujemy ich jako niezależnych obserwacji.
          Wynik zależy od segmentacji, modelu, powtarzanych nazw i struktury sekcji, którą globalne tasowanie również usuwa.
          Zdanie może zawierać kilka faktów; wysoki cosinus nie oznacza identycznej informacji ani braku sprzeczności.
          Nie ustalamy na tej podstawie progów D/F/Add/R.</p>
      </section>
      <details className="distance-details"><summary>Wyniki dla wszystkich artykułów</summary>
        <div className="research-table-scroll" tabIndex={0} role="region" aria-label="Wyniki artykułów DiverseSumm">
          <table className="grid research-results-table"><thead><tr><th>Artykuł</th><th>Zdania</th><th>Sąsiedzi</th><th>Losowa kolejność: oczekiwana średnia</th><th>Różnica</th></tr></thead>
            <tbody>{corpus.articles.map(a => <tr key={a.id}><th>{a.title}</th><td>{a.sentenceCount}</td><td>{number(a.adjacentMean)}</td><td>{number(a.expectedRandomMean)}</td><td>{number(a.effect)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
      <details className="distance-details"><summary>Odtwarzanie badania i metadane</summary>
        <p>Uruchom z katalogu projektu. Skrypt czyta istniejący korpus; nie pobiera ani nie nadpisuje artykułów.</p>
        <pre><code>{`python backend/sentence_distance_cohort.py --min-sentences ${cohort.selection.minSentences} --max-sentences ${cohort.selection.maxSentences}`}</code></pre>
        <p>Model: <code>{corpus.model}</code>. Rewizja: <code>{corpus.modelRevision}</code>.
          Embeddingi są zapisywane w lokalnej pamięci podręcznej; ponowne uruchomienie używa ich dla niezmienionych danych i modelu.</p>
        <p>Data obliczeń UTC: {corpus.generatedUtc}. Ziarno: {corpus.seed}. NumPy: {corpus.versions.numpy}.
          Skrót korpusu: <code>{corpus.corpusFingerprint}</code>.</p>
        <p>Podsumowanie: <code>frontend/src/researchData/diverseLengthDistance.json</code>.
          Szczegóły artykułów i wykresy: <code>frontend/public/research/sentence-distance/</code>.
          Pełna metoda: <code>research/sentence_distance/README.md</code>.</p>
      </details>
    </>}
  </article>;
}
