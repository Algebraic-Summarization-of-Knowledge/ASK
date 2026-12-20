import { useState } from "react";

type Bin = { lower: number; upper: number; share: number };
export function pairHistogram(values: number[], binCount = 40): Bin[] {
  const counts = Array.from({ length: binCount }, () => 0);
  values.forEach(value => counts[Math.max(0, Math.min(binCount - 1, Math.floor((value + 1) / 2 * binCount)))]++);
  return counts.map((count, i) => ({ lower: -1 + i * 2 / binCount, upper: -1 + (i + 1) * 2 / binCount, share: values.length ? count / values.length : 0 }));
}
const number = (value: number) => value.toLocaleString("pl-PL", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const percent = (value: number) => value.toLocaleString("pl-PL", { style: "percent", maximumFractionDigits: 2 });

export default function SimilarityDistributionChart({ bins, aggregate = false, description = "Rozkład podobieństw wszystkich par zdań. Strzałki wybierają przedział." }: { bins: Bin[]; aggregate?: boolean; description?: string }) {
  const [active, setActive] = useState<number | null>(null);
  const width = 960, height = 320, left = 64, right = 22, top = 36, bottom = 267;
  const x = (value: number) => left + (value + 1) / 2 * (width - left - right);
  const maximum = Math.max(.01, ...bins.map(bin => bin.share)) * 1.12;
  const y = (value: number) => bottom - value / maximum * (bottom - top);
  const selected = active === null ? null : bins[active];
  return <figure className="distance-figure"><div className="distance-interactive-chart">
    <svg viewBox={`0 0 ${width} ${height}`} role="group" tabIndex={0}
      aria-label={description}
      onFocus={() => setActive(index => index ?? 0)} onBlur={() => setActive(null)}
      onPointerLeave={event => { if (event.pointerType !== "touch") setActive(null); }}
      onKeyDown={event => {
        if (event.key === "Escape") { setActive(null); return; }
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        setActive(index => event.key === "Home" ? 0 : event.key === "End" ? bins.length - 1
          : Math.max(0, Math.min(bins.length - 1, (index ?? 0) + (event.key === "ArrowLeft" ? -1 : 1))));
      }}>
      <text x={width / 2} y={20} textAnchor="middle" fontSize="16">Rozkład podobieństw par zdań</text>
      {[0, .25, .5, .75, 1].map(fraction => <g key={fraction}>
        <line x1={left} x2={width - right} y1={y(maximum * fraction)} y2={y(maximum * fraction)} stroke="#ddd" />
        <text x={left - 8} y={y(maximum * fraction) + 4} textAnchor="end" fontSize="12">{percent(maximum * fraction)}</text>
      </g>)}
      {bins.map((bin, i) => <g key={i} onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)}>
        <rect x={x(bin.lower)} y={top} width={x(bin.upper) - x(bin.lower)} height={bottom - top} fill="transparent" />
        <rect data-bin={i} x={x(bin.lower) + .5} y={y(bin.share)} width={Math.max(.5, x(bin.upper) - x(bin.lower) - 1)} height={bottom - y(bin.share)} fill={active === i ? "#254b70" : "#879fb5"} />
      </g>)}
      {[-1, -.5, 0, .5, 1].map(value => <text key={value} x={x(value)} y={288} textAnchor="middle" fontSize="12">{number(value)}</text>)}
      <text x={width / 2} y={312} textAnchor="middle" fontSize="13">Podobieństwo cosinusowe</text>
      <text transform={`translate(16 ${(top + bottom) / 2}) rotate(-90)`} textAnchor="middle" fontSize="12">{aggregate ? "Średni udział par w artykule" : "Udział par"}</text>
    </svg>
    {selected && <div role="tooltip" className="distance-chart-tooltip" style={{ left: `clamp(8px, ${x(selected.lower) / width * 100}%, max(8px, calc(100% - 236px)))` }}>
      <strong>Podobieństwo: {number(selected.lower)} do {number(selected.upper)}</strong>
      <span>{aggregate ? "Średni udział par w artykule" : "Udział par"}: {percent(selected.share)}</span>
    </div>}
  </div></figure>;
}
