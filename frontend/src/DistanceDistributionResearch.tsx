import { useState } from "react";
import report from "./researchData/diverseGapDistributions.json";
import SimilarityDistributionChart from "./SimilarityDistributionChart";

const number = (value: number) => value.toLocaleString("pl-PL", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export default function DistanceDistributionResearch() {
  const [distance, setDistance] = useState(1);
  const row = report.distances[distance - 1];
  return <section className="research-section" aria-labelledby="gap-distribution-title">
    <h3 id="gap-distribution-title">Rozkład podobieństw dla wybranej odległości</h3>
    <label className="distance-selector" htmlFor="distribution-gap">
      Odległość: {distance}{distance === 1 ? " (bezpośredni sąsiedzi)" : ""}
      <input id="distribution-gap" type="range" min={1} max={report.distances.length} value={distance}
        onChange={event => setDistance(Number(event.target.value))} />
    </label>
    <p>Wybieramy tylko pary, dla których odległość między zdaniami wynosi {distance}.
      {" "}W każdym artykule liczymy procent par w poszczególnych przedziałach podobieństwa, potem uśredniamy procenty po artykułach.
      Dla każdej odległości używamy tych samych {row.articleCount} tekstów.</p>
    <SimilarityDistributionChart key={distance} bins={row.bins} aggregate
      description={`Rozkład podobieństw par zdań oddalonych o ${distance}. Strzałki wybierają przedział.`} />
    <dl className="distance-summary">
      <div><dt>Pary dla tej odległości</dt><dd>{row.pairCount.toLocaleString("pl-PL")}</dd></div>
      <div><dt>Średnie podobieństwo</dt><dd>{number(row.mean)}</dd></div>
      <div><dt>Mediana</dt><dd>{number(row.median)}</dd></div>
      <div><dt>Odchylenie standardowe</dt><dd>{number(row.std)}</dd></div>
      <div><dt>Q25</dt><dd>{number(row.q25)}</dd></div>
      <div><dt>Q75</dt><dd>{number(row.q75)}</dd></div>
    </dl>
    <p>Statystyki opisują rozkład podobieństw par z równą wagą każdego artykułu.
      Zmieniając odległość, możesz porównać położenie, rozrzut i kształt rozkładu.</p>
  </section>;
}
