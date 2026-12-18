import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";

type Point = {
  distance: number; mean: number; q25: number; q75: number;
  count?: number; articles?: number; pairs?: number;
};
const number = (value: number) => value.toLocaleString("pl-PL", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const integer = (value: number) => value.toLocaleString("pl-PL");

export default function InteractiveDistanceChart({ rows, title = "Podobieństwo a odległość zdań" }: { rows: Point[]; title?: string }) {
  const [active, setActive] = useState<number | null>(null);
  const tooltipId = useId();
  if (!rows.length) return null;
  const width = 960, height = 465, left = 64, right = 22;
  const top = 36, bottom = 300, countTop = 352, countBottom = 414;
  const minDistance = rows[0].distance, maxDistance = rows[rows.length - 1].distance;
  const x = (gap: number) => rows.length === 1 ? (left + width - right) / 2
    : left + (gap - minDistance) / (maxDistance - minDistance) * (width - left - right);
  const y = (value: number) => top + (1 - value) / 2 * (bottom - top);
  const aggregate = rows[0].articles !== undefined;
  const count = (row: Point) => aggregate ? row.articles ?? 0 : row.count ?? 0;
  const maxCount = Math.max(1, ...rows.map(count));
  const mean = rows.map(r => `${x(r.distance)},${y(r.mean)}`).join(" ");
  const band = [...rows.map(r => `${x(r.distance)},${y(r.q25)}`), ...[...rows].reverse().map(r => `${x(r.distance)},${y(r.q75)}`)].join(" ");
  const selected = active === null ? null : rows[active];
  const barWidth = Math.max(.5, Math.min(20, (width - left - right) / rows.length * .8));
  const ticks = [...new Set([minDistance, ...Array.from({ length: 4 }, (_, i) => Math.round(minDistance + (maxDistance - minDistance) * (i + 1) / 4))])];
  function move(event: PointerEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const position = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    if (position.x < left - 8 || position.x > width - right + 8 || position.y < top || position.y > countBottom) {
      setActive(null);
      return;
    }
    const gap = minDistance + (position.x - left) / (width - left - right) * (maxDistance - minDistance);
    let nearest = 0;
    rows.forEach((row, i) => { if (Math.abs(row.distance - gap) < Math.abs(rows[nearest].distance - gap)) nearest = i; });
    setActive(nearest);
  }
  function navigate(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key === "Escape") { setActive(null); return; }
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    setActive(index => event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1
      : Math.max(0, Math.min(rows.length - 1, (index ?? 0) + (event.key === "ArrowLeft" ? -1 : 1))));
  }
  return <figure className="distance-figure">
    <div className="distance-interactive-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="group" tabIndex={0}
        aria-label={`${title}. Najedź na punkt lub użyj strzałek w lewo i w prawo, aby odczytać wynik.`}
        aria-describedby={selected ? tooltipId : undefined}
        onPointerMove={move} onPointerDown={move} onPointerLeave={event => { if (event.pointerType !== "touch") setActive(null); }}
        onFocus={() => setActive(index => index ?? 0)} onBlur={() => setActive(null)} onKeyDown={navigate}>
        <text x={width / 2} y={20} textAnchor="middle" fontSize="16">{title}</text>
        {[-1, -.5, 0, .5, 1].map(tick => <g key={tick}>
          <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke="#ddd" />
          <text x={left - 10} y={y(tick) + 4} textAnchor="end" fontSize="12">{number(tick)}</text>
        </g>)}
        <text transform={`translate(16 ${(top + bottom) / 2}) rotate(-90)`} textAnchor="middle" fontSize="12">Podobieństwo cosinusowe</text>
        <polygon points={band} fill="#dbe5ef" />
        <polyline points={mean} fill="none" stroke="#254b70" strokeWidth="2" />
        {rows.map(row => <circle key={row.distance} data-distance={row.distance} cx={x(row.distance)} cy={y(row.mean)} r={rows.length > 200 ? 1.5 : 2.8} fill="#254b70" />)}
        <rect x={left} y={322} width={16} height={9} fill="#dbe5ef" />
        <text x={left + 24} y={331} fontSize="12">25.-75. percentyl {aggregate ? "średnich artykułów" : "par"}</text>
        <line x1={left + 295} x2={left + 315} y1={327} y2={327} stroke="#254b70" strokeWidth="2" />
        <text x={left + 324} y={331} fontSize="12">Średnia{aggregate ? " po artykułach" : ""}</text>
        {[0, maxCount].map(value => <text key={value} x={left - 10} y={countBottom - value / maxCount * (countBottom - countTop) + 4} textAnchor="end" fontSize="12">{integer(value)}</text>)}
        <text transform={`translate(16 ${(countTop + countBottom) / 2}) rotate(-90)`} textAnchor="middle" fontSize="12">{aggregate ? "Artykuły" : "Pary"}</text>
        {rows.map(row => <rect key={row.distance} x={x(row.distance) - barWidth / 2} y={countBottom - count(row) / maxCount * (countBottom - countTop)} width={barWidth} height={count(row) / maxCount * (countBottom - countTop)} fill="#8798a8" />)}
        {ticks.map(gap => <text key={gap} x={x(gap)} y={435} textAnchor="middle" fontSize="12">{gap}</text>)}
        <text x={width / 2} y={459} textAnchor="middle" fontSize="13">Odległość w zdaniach (1 = bezpośredni sąsiedzi)</text>
        {selected && <g pointerEvents="none">
          <line x1={x(selected.distance)} x2={x(selected.distance)} y1={top} y2={countBottom} stroke="#597b99" strokeDasharray="4 4" />
          <circle cx={x(selected.distance)} cy={y(selected.mean)} r={5} fill="#254b70" stroke="white" strokeWidth="2" />
        </g>}
      </svg>
      {selected && <div id={tooltipId} role="tooltip" className="distance-chart-tooltip"
        style={{ left: `clamp(8px, ${x(selected.distance) / width * 100}%, max(8px, calc(100% - 236px)))` }}>
        <strong>Odległość: {selected.distance}</strong>
        <span>Średnie podobieństwo: {number(selected.mean)}</span>
        {aggregate && <span>Artykuły: {integer(selected.articles ?? 0)}</span>}
        <span>Pary: {integer(selected.pairs ?? selected.count ?? 0)}</span>
        <span>Q25: {number(selected.q25)}; Q75: {number(selected.q75)}</span>
      </div>}
    </div>
  </figure>;
}
