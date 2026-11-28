import { useState } from "react";
import Button from "./components/Button";
import {
  DEFAULTS,
  assess,
  bandsOverlap,
  benchmarkM,
  decisions,
  generate,
  run,
  showAtoms,
  start,
  step,
  sweepM,
  type Assessment,
  type Atom,
  type BenchmarkRow,
  type LoopState,
  type Params,
  type World,
} from "./loop";

const SWEEP = [0.05, 0.1, 0.25, 0.5, 1];

const FIELDS: { key: keyof Params; label: string; step?: number }[] = [
  { key: "seed", label: "Ziarno" },
  { key: "facts", label: "Fakty w kracie" },
  { key: "infects", label: "Fakty złośliwe" },
  { key: "sentencesA", label: "Zdania A" },
  { key: "sentencesB", label: "Zdania B" },
  { key: "sentenceMin", label: "Atomy w zdaniu, od" },
  { key: "sentenceMax", label: "Atomy w zdaniu, do" },
  { key: "pInfect", label: "P(zdanie złośliwe w B)", step: 0.05 },
  { key: "onMin", label: "Podobieństwo faktów, od", step: 0.01 },
  { key: "onMax", label: "Podobieństwo faktów, do", step: 0.01 },
  { key: "infectSim", label: "Sztywne podobieństwo złośliwych", step: 0.01 },
  { key: "deleteCeiling", label: "Próg delete", step: 0.01 },
  { key: "theta", label: "Próg new / fusion", step: 0.01 },
  { key: "k", label: "k dopasowań (0 = wszystkie)" },
  { key: "m", label: "M, udział new i fusion na turę", step: 0.05 },
];

function Field({
  label,
  value,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="play-field">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(event) => onChange(event.target.value === "" ? 0 : Number(event.target.value))}
      />
    </label>
  );
}

function Verdict({ state }: { state: LoopState }) {
  const result = assess(state);
  if (!state.done) {
    return <p>Pętla jest w toku, tura {state.iteration}. Sukces liczy się po dojściu do końca.</p>;
  }
  return (
    <p>
      <strong>{result.success ? "Sukces." : "Nie domknięte."}</strong> Pokryte fakty: {result.covered.join(", ") || "brak"}.
      Brakuje: {result.missing.join(", ") || "nic"}. Złośliwe w wyniku: {result.infectIn.join(", ") || "brak"}.
      Redundantne zdania: {result.redundant.join(", ") || "brak"}. Zostało w B: {result.leftover.join(", ") || "nic"}.
      Tury: {result.iterations}.
    </p>
  );
}

function FactGraph({ world }: { world: World }) {
  const width = 560;
  const height = 460;
  const facts = world.atoms.filter((atom) => atom.kind === "fact");
  const infects = world.atoms.filter((atom) => atom.kind === "infect");
  const place = new Map<string, { x: number; y: number }>();
  facts.forEach((atom, index) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / facts.length;
    place.set(atom.id, {
      x: width / 2 + 168 * Math.cos(angle),
      y: 188 + 148 * Math.sin(angle),
    });
  });
  infects.forEach((atom, index) => {
    const span = Math.max(infects.length - 1, 1);
    place.set(atom.id, {
      x: width / 2 + (index - (infects.length - 1) / 2) * Math.min(90, 360 / span),
      y: 400,
    });
  });
  const at = (atom: Atom) => place.get(atom.id)!;
  const edges: { a: Atom; b: Atom; value: number }[] = [];
  for (let i = 0; i < world.atoms.length; i += 1) {
    for (let j = i + 1; j < world.atoms.length; j += 1) {
      edges.push({ a: world.atoms[i], b: world.atoms[j], value: world.matrix[i][j] });
    }
  }

  return (
    <figure className="play-graph">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Graf podobieństwa faktów">
        {edges.map((edge) => {
          const from = at(edge.a);
          const to = at(edge.b);
          const infect = edge.a.kind === "infect" || edge.b.kind === "infect";
          const midX = (from.x + to.x) / 2;
          const midY = (from.y + to.y) / 2;
          return (
            <g key={`${edge.a.id}-${edge.b.id}`}>
              <line
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke="#000"
                strokeWidth={infect ? 1 : 1 + edge.value}
                strokeOpacity={infect ? 0.18 : 0.25 + edge.value * 0.6}
              />
              {infect ? null : (
                <text x={midX} y={midY} textAnchor="middle" dominantBaseline="middle" className="play-edge">
                  {edge.value.toFixed(2)}
                </text>
              )}
            </g>
          );
        })}
        {world.atoms.map((atom) => {
          const point = at(atom);
          const infect = atom.kind === "infect";
          return (
            <g key={atom.id}>
              <circle cx={point.x} cy={point.y} r={16} fill={infect ? "#fff" : "#000"} stroke="#000" />
              <text
                x={point.x}
                y={point.y}
                textAnchor="middle"
                dominantBaseline="middle"
                className={infect ? "play-node" : "play-node on"}
              >
                {atom.id}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption>
        Węzły to fakty. Waga krawędzi jest z macierzy i nie zmienia się w turach. Puste węzły to fakty złośliwe, ich krawędzie mają jedną sztywną wagę.
      </figcaption>
    </figure>
  );
}

function Doc({ title, sentences }: { title: string; sentences: { id: string; atoms: string[] }[] }) {
  return (
    <div>
      <h3>{title}</h3>
      {sentences.length === 0 ? (
        <p>pusto</p>
      ) : (
        <ul className="play-doc">
          {sentences.map((sentence) => (
            <li key={sentence.id}>
              <strong>{sentence.id}</strong> {showAtoms(sentence.atoms)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Playground({ hidden = false }: { hidden?: boolean }) {
  const [params, setParams] = useState<Params>(DEFAULTS);
  const [world, setWorld] = useState<World | null>(null);
  const [loop, setLoop] = useState<LoopState | null>(null);
  const [sweep, setSweep] = useState<{ m: number; assessment: Assessment }[] | null>(null);
  const [benchmark, setBenchmark] = useState<BenchmarkRow[] | null>(null);
  const [benchmarkRunning, setBenchmarkRunning] = useState(false);
  const [benchmarkProgress, setBenchmarkProgress] = useState(0);
  const [benchmarkError, setBenchmarkError] = useState<string | null>(null);

  function set<K extends keyof Params>(key: K, value: Params[K]) {
    setParams((current) => ({ ...current, [key]: value }));
  }

  function build(next = params): World {
    const generated = generate(next);
    setWorld(generated);
    setLoop(start(generated));
    setSweep(null);
    return generated;
  }

  async function runBenchmark() {
    setBenchmarkRunning(true);
    setBenchmark(null);
    setBenchmarkError(null);
    setBenchmarkProgress(0);
    try {
      setBenchmark(await benchmarkM(params, SWEEP, setBenchmarkProgress));
    } catch (error) {
      setBenchmarkError(error instanceof Error ? error.message : "Nie udało się wykonać benchmarku.");
    } finally {
      setBenchmarkRunning(false);
    }
  }

  const current = loop && world ? decisions(world, loop.a, loop.b) : [];

  return (
    <section className="panel wide playground" hidden={hidden}>
      <p>
        Dokumenty A i B są podzbiorami kraty faktów. Macierz podobieństwa jest wylosowana raz i dalej się nie zmienia.
        Duplicate spada całe na początku tury. Potem losowo wchodzi M z puli new i fusion, bez pierwszeństwa żadnej z nich.
        Delete zostaje poza dokumentem. Sukces to pełne pokrycie faktów właściwych, zero złośliwych i brak redundantnych zdań.
        Większe M może zostawić więcej redundantnych zdań przed końcowym sprzątaniem; benchmark pokazuje wynik przed i po nim.
      </p>
      {bandsOverlap(params) ? (
        <p>
          Pasma nachodzą na siebie. Fakty właściwe mogą zejść do progu delete albo złośliwe mogą go przekroczyć, więc próg
          przestaje oddzielać infekcję od reszty.
        </p>
      ) : null}
      <div className="play-fields">
        {FIELDS.map((field) => (
          <Field
            key={field.key}
            label={field.label}
            step={field.step}
            value={params[field.key] as number}
            onChange={(value) => set(field.key, value as Params[typeof field.key])}
          />
        ))}
        <label className="play-field play-check">
          <span>A i B pokrywają wszystkie fakty</span>
          <input
            type="checkbox"
            checked={params.coverAll}
            onChange={(event) => set("coverAll", event.target.checked)}
          />
        </label>
      </div>
      <div className="play-actions">
        <Button onClick={() => build()}>Generuj</Button>
        <Button onClick={() => loop && setLoop(step(loop))} disabled={!loop || loop.done}>
          Krok
        </Button>
        <Button onClick={() => loop && setLoop(run(loop))} disabled={!loop || loop.done}>
          Do końca
        </Button>
        <Button
          onClick={() => {
            const generated = world ?? build();
            setSweep(sweepM(generated, SWEEP));
          }}
        >
          Porównaj M
        </Button>
        <Button onClick={runBenchmark} disabled={benchmarkRunning}>
          {benchmarkRunning ? `Benchmark: ${benchmarkProgress}/100` : "Benchmark 100 ziaren"}
        </Button>
      </div>
      {benchmarkRunning ? <p role="status">Przetworzono {benchmarkProgress} ze 100 ziaren.</p> : null}
      {benchmarkError ? <p role="alert">{benchmarkError}</p> : null}
      {benchmark ? (
        <>
          <p>
            Benchmark dla ziaren 1-100, według ustawień formularza z chwili uruchomienia.
            Pole ziarna i pojedyncza wartość M są zastępowane wartościami benchmarku.
            Każde M jest sprawdzane na tych samych światach. Oceniamy ten sam przebieg przed i po końcowym sprzątaniu.
            Redundantne zdanie to takie, którego wszystkie fakty zawiera inne pojedyncze zdanie, identyczne zdania
            są liczone jako redundantne każde z osobna.
            Średnia liczba redundantnych zdań to liczba zdań na jedną próbę.
            Na przykład 2,8 oznacza średnio 2,8 zdania na próbę w 100 próbach.
            Porównania obejmują obliczenia podobieństwa zdań w pętli.
          </p>
          <table className="grid summary">
            <caption>Benchmark 100 ziaren</caption>
            <thead>
              <tr>
                <th>M</th>
                <th>próby</th>
                <th>średnia liczba porównań</th>
                <th>średnia liczba tur</th>
                <th>Średnia liczba redundantnych zdań przed sprzątaniem</th>
                <th>Średnia liczba redundantnych zdań po sprzątaniu</th>
              </tr>
            </thead>
            <tbody>
              {benchmark.map((row) => (
                <tr key={row.m}>
                  <td>{row.m}</td>
                  <td>{row.runs}</td>
                  <td>{row.meanComparisons.toLocaleString("pl-PL", { maximumFractionDigits: 2 })}</td>
                  <td>{row.meanIterations.toLocaleString("pl-PL", { maximumFractionDigits: 2 })}</td>
                  <td>{row.meanRedundantBeforeCleanup.toLocaleString("pl-PL", { maximumFractionDigits: 2 })}</td>
                  <td>{row.meanRedundantAfterCleanup.toLocaleString("pl-PL", { maximumFractionDigits: 2 })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
      {loop ? (
        <>
          <Verdict state={loop} />
          <div className="play-docs">
            <Doc title="A teraz" sentences={loop.a} />
            <Doc title="B jeszcze w kolejce" sentences={loop.b} />
          </div>
          <table className="grid summary">
            <thead>
              <tr>
                <th>zdanie B</th>
                <th>atomy</th>
                <th>decyzja wobec aktualnego A</th>
                <th>najbliższe</th>
                <th>podobieństwo</th>
              </tr>
            </thead>
            <tbody>
              {current.map((item) => (
                <tr key={item.sentence.id}>
                  <td>{item.sentence.id}</td>
                  <td>{showAtoms(item.sentence.atoms)}</td>
                  <td>{item.label}</td>
                  <td>{item.target ?? "—"}</td>
                  <td>{item.sim.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {loop.log.length > 0 ? (
            <ol className="play-log">
              {loop.log.map((turn, index) => (
                <li key={index}>
                  Tura {index + 1}. Duplicate usunięte: {turn.removed.join(", ") || "brak"}. Z puli {turn.pending}{" "}
                  weszło:{" "}
                  {turn.applied.length === 0
                    ? "nic"
                    : turn.applied
                        .map((item) =>
                          item.label === "fusion"
                            ? `${item.sentence} fusion→${item.target} (${showAtoms(item.atoms)})`
                            : `${item.sentence} new (${showAtoms(item.atoms)})`,
                        )
                        .join("; ")}
                  .
                </li>
              ))}
            </ol>
          ) : null}
        </>
      ) : null}
      {sweep ? (
        <table className="grid summary">
          <thead>
            <tr>
              <th>M</th>
              <th>tury</th>
              <th>porównania zdań</th>
              <th>brakujące fakty</th>
              <th>złośliwe w wyniku</th>
              <th>redundantne zdania</th>
              <th>wynik</th>
            </tr>
          </thead>
          <tbody>
            {sweep.map((row) => (
              <tr key={row.m} className={row.assessment.success ? "chosen" : ""}>
                <td>{row.m}</td>
                <td>{row.assessment.iterations}</td>
                <td>{row.assessment.comparisons}</td>
                <td>{row.assessment.missing.join(", ") || "0"}</td>
                <td>{row.assessment.infectIn.join(", ") || "0"}</td>
                <td>{row.assessment.redundant.length}</td>
                <td>{row.assessment.success ? "sukces" : "nie"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {world && world.atoms.length <= 12 ? <FactGraph world={world} /> : null}
      {world && world.atoms.length <= 10 ? (
        <table className="grid summary">
          <thead>
            <tr>
              <th />
              {world.atoms.map((atom) => (
                <th key={atom.id}>{atom.id}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {world.atoms.map((row, i) => (
              <tr key={row.id}>
                <th>{row.id}</th>
                {world.matrix[i].map((value, j) => (
                  <td key={world.atoms[j].id}>{value.toFixed(2)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}
