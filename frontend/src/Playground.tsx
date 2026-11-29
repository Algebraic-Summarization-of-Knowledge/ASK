import { useState } from "react";
import Button from "./components/Button";
import ButtonBar from "./components/ButtonBar";
import {
  DEFAULTS,
  assess,
  bandsOverlap,
  benchmarkM,
  decisions,
  generate,
  showAtoms,
  similarityDetail,
  start,
  step,
  sweepM,
  type Assessment,
  type BenchmarkRow,
  type LoopState,
  type Params,
  type Sentence,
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

function contains(inner: string[], outer: string[]): boolean {
  const have = new Set(outer);
  return inner.every((atom) => have.has(atom));
}

function SentenceStar({
  center,
  leaves,
}: {
  center: Sentence;
  leaves: { sentence: Sentence; sim: number; best: boolean }[];
}) {
  const size = 420;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 150;
  const points = leaves.map((_, index) => {
    const angle = (2 * Math.PI * index) / Math.max(leaves.length, 1) - Math.PI / 2;
    return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
  });

  return (
    <figure className="play-star">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Powiązania zdania ${center.id}`}>
        {leaves.map((leaf, index) => {
          const point = points[index];
          return (
            <g key={leaf.sentence.id}>
              <line
                x1={cx}
                y1={cy}
                x2={point.x}
                y2={point.y}
                stroke="#000"
                strokeWidth={leaf.best ? 2.5 : 1}
              />
              <text x={(cx + point.x) / 2} y={(cy + point.y) / 2} textAnchor="middle" className="play-edge">
                {leaf.sim.toFixed(2)}
              </text>
              <circle cx={point.x} cy={point.y} r="8" />
              <text x={point.x} y={point.y + 22} fontSize="11" textAnchor="middle">
                {leaf.sentence.id} {showAtoms(leaf.sentence.atoms)}
              </text>
            </g>
          );
        })}
        <circle cx={cx} cy={cy} r="10" />
        <text x={cx} y={cy - 18} fontSize="12" textAnchor="middle">
          {center.id} {showAtoms(center.atoms)}
        </text>
      </svg>
    </figure>
  );
}

function trace(world: World): LoopState[] {
  const frames = [start(world)];
  let guard = 0;
  while (!frames[frames.length - 1].done && guard < 1000) {
    frames.push(step(frames[frames.length - 1]));
    guard += 1;
  }
  return frames;
}

type Stage = { kind: "classify" | "apply"; before: LoopState; after: LoopState };

function stagesOf(frames: LoopState[]): Stage[] {
  const stages: Stage[] = [];
  for (let i = 1; i < frames.length; i += 1) {
    const before = frames[i - 1];
    const after = frames[i];
    const turn = after.log[after.log.length - 1];
    stages.push({ kind: "classify", before, after });
    if (turn.pending > 0 || turn.applied.length > 0) stages.push({ kind: "apply", before, after });
  }
  return stages;
}

function classLine(item: { sentence: { id: string; atoms: string[] }; label: string; target: string | null }): string {
  const atoms = showAtoms(item.sentence.atoms);
  if (item.label === "fusion") return `${item.sentence.id} ${atoms} — fusion z ${item.target}`;
  if (item.label === "new") return `${item.sentence.id} ${atoms} — new, nowe zdanie na końcu A`;
  if (item.label === "delete") return `${item.sentence.id} ${atoms} — delete`;
  return `${item.sentence.id} ${atoms} — duplicate`;
}

function StepBody({
  world,
  before,
  after,
  index,
  kind,
}: {
  world: World;
  before: LoopState;
  after: LoopState;
  index: number;
  kind: "classify" | "apply";
}) {
  const turn = after.log[after.log.length - 1];
  const compared = before.b.length * before.a.length;
  const removed = turn.removed.length > 0 ? turn.removed.join(", ") : "żadne";
  const deleted = turn.deleted.length > 0 ? turn.deleted.join(", ") : "żadne";
  const entered =
    turn.applied.length === 0
      ? "Z puli nic nie weszło."
      : `Weszło ${turn.applied.length} z ${turn.pending}: ${turn.applied
          .map((item) =>
            item.label === "fusion"
              ? `${item.sentence} fusion, fakty łączą się z ${item.target}`
              : `${item.sentence} new, dokłada się na końcu A`,
          )
          .join("; ")}.`;
  const items = decisions(world, before.a, before.b);
  const pool = items.filter((item) => item.label === "new" || item.label === "fusion");
  const appliedIds = new Set(turn.applied.map((item) => item.sentence));
  const dropped = (after.aBeforeCleanup ?? []).filter((sentence) => !after.a.some((kept) => kept.id === sentence.id));

  return (
    <article className="play-step">
      <h3>
        Krok {index}. {kind === "classify" ? "Klasyfikacja." : "Losowe M."}
      </h3>
      {kind === "classify" ? (
        <p>
          Wagi zdań są policzone ({compared} porównań), A jeszcze się nie zmienia. Fusion:{" "}
          {pool.filter((item) => item.label === "fusion").map((item) => item.sentence.id).join(", ") || "żadne"}. New:{" "}
          {pool.filter((item) => item.label === "new").map((item) => item.sentence.id).join(", ") || "żadne"}. Delete:{" "}
          {deleted}. Duplicate: {removed}.
          {pool.length === 0
            ? " Pula fusion i new jest pusta, więc kolejnego M nie ma i pętla się kończy."
            : " Następny krok losuje M% tylko z fusion i new. Kolejne M jest dopiero po następnej klasyfikacji."}
        </p>
      ) : (
        <p>
          Pula fusion i new: {turn.pending}. M = {before.world.params.m}, czyli{" "}
          {before.world.params.m} × {turn.pending} = {(before.world.params.m * turn.pending).toFixed(2)}, po zaokrągleniu{" "}
          {Math.round(before.world.params.m * turn.pending)}
          {Math.round(before.world.params.m * turn.pending) < 1 ? ". Z niepustej puli wchodzi co najmniej 1" : ""}. {entered}{" "}
          Delete wypadają z kolejki: {deleted}. Duplicate wypadają: {removed}.
          {pool.filter((item) => !appliedIds.has(item.sentence.id)).length === 0
            ? " Na kolejne M nic nie zostaje."
            : ` Na kolejne M, dopiero po nowej klasyfikacji, zostaje: ${pool
                .filter((item) => !appliedIds.has(item.sentence.id))
                .map((item) => item.sentence.id)
                .join(", ")}.`}
        </p>
      )}
      <ul className="play-pairs">
        {items.length === 0 ? (
          <li>Kolejka B jest pusta.</li>
        ) : (
          items.map((item) => <li key={item.sentence.id}>{classLine(item)}</li>)
        )}
      </ul>
      {after.done ? (
        <p>
          {dropped.length > 0
            ? `Sprzątanie na końcu usuwa zdania, które są podzbiorem innego zdania: ${dropped.map((sentence) => sentence.id).join(", ")}.`
            : "Sprzątanie na końcu nie usuwa żadnego zdania."}
        </p>
      ) : null}
      {kind === "apply" ? null : (
        <p>
          Podobieństwo dwóch zdań jest średnią wag fakt–fakt. Zdanie z 1 faktem i zdanie z 3 faktami dają 3 pary. Każda para
          bierze wagę z macierzy na dole strony. Średnia tych wag jest liczbą na krawędzi grafu. Grubsza krawędź prowadzi do
          zdania A o najwyższej średniej.
        </p>
      )}
      {kind === "apply" ? null : (
        <p>Graf pod każdym zdaniem B jest jak graf okien w DiverseSumm: środek to to zdanie, liście to zdania A.</p>
      )}
      {kind === "apply"
        ? null
        : items.map((item) => (
        <section key={item.sentence.id} className="play-step">
          <h3>
            {item.sentence.id} {showAtoms(item.sentence.atoms)} — {item.label}
          </h3>
          <p>{item.because}</p>
          {before.a.length === 0 ? (
            <p>W A nie ma zdań, więc nie ma par do uśrednienia.</p>
          ) : (
            <ul className="play-pairs">
              {before.a.map((other) => {
                const detail = similarityDetail(world, item.sentence.atoms, other.atoms);
                const nearest = other.id === item.target;
                const held = contains(item.sentence.atoms, other.atoms);
                return (
                  <li key={other.id}>
                    {other.id} ({showAtoms(other.atoms)}):{" "}
                    {detail.pairs.map((pair) => `${pair.left}–${pair.right} ${pair.value.toFixed(2)}`).join(", ")}. Par{" "}
                    {detail.pairs.length}, średnia {detail.sim.toFixed(2)}.
                    {nearest ? " Najbliższe." : ""}
                    {held ? " Zawiera wszystkie fakty tego zdania." : ""}
                  </li>
                );
              })}
            </ul>
          )}
          <SentenceStar
            center={item.sentence}
            leaves={before.a.map((other) => ({
              sentence: other,
              sim: similarityDetail(world, item.sentence.atoms, other.atoms).sim,
              best: other.id === item.target,
            }))}
          />
        </section>
      ))}
      <div className="play-docs">
        <Doc
          title={kind === "classify" ? "A w tej klasyfikacji" : "A po tym M"}
          sentences={kind === "classify" ? before.a : after.a}
        />
        <Doc
          title={kind === "classify" ? "B w tej klasyfikacji" : "B po tym M"}
          sentences={kind === "classify" ? before.b : after.b}
        />
      </div>
    </article>
  );
}

function Lattice({ world, loop }: { world: World; loop: LoopState }) {
  const facts = world.atoms.filter((atom) => atom.kind === "fact");
  const infects = world.atoms.filter((atom) => atom.kind === "infect");
  const columns = [...facts, ...infects];
  const turn = loop.log[loop.log.length - 1];
  const moved = new Set([...(turn?.removed ?? []), ...(turn?.applied.map((item) => item.sentence) ?? [])]);

  function rows(title: string, sentences: { id: string; atoms: string[] }[]) {
    return (
      <>
        <tr>
          <th colSpan={columns.length + 1}>{title}</th>
        </tr>
        {sentences.length === 0 ? (
          <tr>
            <td colSpan={columns.length + 1}>pusto</td>
          </tr>
        ) : (
          sentences.map((sentence) => (
            <tr key={sentence.id} className={moved.has(sentence.id) ? "play-moved" : undefined}>
              <th>{sentence.id}</th>
              {columns.map((atom) => (
                <td key={atom.id}>{sentence.atoms.includes(atom.id) ? atom.id : ""}</td>
              ))}
            </tr>
          ))
        )}
      </>
    );
  }

  return (
    <table className="grid summary play-lattice">
      <caption>
        {loop.iteration === 0
          ? "Stan początkowy. Następny wykonuje pierwszy krok."
          : `Po kroku ${loop.iteration}${loop.done ? ", pętla skończona" : ""}. ${
              turn
                ? `Z kolejki wypadło: ${[...turn.removed, ...turn.deleted].join(", ") || "nic"}. Weszło: ${
                    turn.applied.map((item) => item.sentence).join(", ") || "nic"
                  }.`
                : ""
            }`}
      </caption>
      <thead>
        <tr>
          <th>Zdanie</th>
          {columns.map((atom) => (
            <th key={atom.id}>{atom.id}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows("Dokument A", loop.a)}
        {rows("Kolejka B", loop.b)}
      </tbody>
    </table>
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
  const [frames, setFrames] = useState<LoopState[]>([]);
  const [cursor, setCursor] = useState(0);
  const [showLattice, setShowLattice] = useState(false);
  const [sweep, setSweep] = useState<{ m: number; assessment: Assessment }[] | null>(null);
  const [benchmark, setBenchmark] = useState<BenchmarkRow[] | null>(null);
  const [showBenchmark, setShowBenchmark] = useState(true);
  const [benchmarkRunning, setBenchmarkRunning] = useState(false);
  const [benchmarkProgress, setBenchmarkProgress] = useState(0);
  const [benchmarkError, setBenchmarkError] = useState<string | null>(null);

  function set<K extends keyof Params>(key: K, value: Params[K]) {
    setParams((current) => ({ ...current, [key]: value }));
  }

  function build(next = params): World {
    const generated = generate(next);
    const frames = trace(generated);
    setWorld(generated);
    setFrames(frames);
    setCursor(0);
    setShowLattice(false);
    setSweep(null);
    return generated;
  }

  async function runBenchmark() {
    setBenchmarkRunning(true);
    setBenchmark(null);
    setShowBenchmark(true);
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

  const stages = stagesOf(frames);
  const stage = stages[cursor] ?? null;
  const finished = frames.length > 0 ? frames[frames.length - 1] : null;

  return (
    <section className="panel wide playground" hidden={hidden}>
      <p>
        Dokumenty A i B są podzbiorami kraty faktów. Macierz podobieństwa faktów jest wylosowana raz i dalej się nie zmienia.
        Klasyfikacja i losowanie M są osobnymi krokami. Najpierw widać, które zdanie jest new, które fusion, które delete, a które duplicate. Potem losowe M bierze część fusion i new. Kolejne M jest dopiero po nowej klasyfikacji.
        W turze każde zdanie B dostaje podobieństwo do każdego zdania A. To średnia wag wszystkich par faktów, po jednym z każdego zdania.
        Sukces to pełne pokrycie faktów właściwych, zero złośliwych i brak redundantnych zdań.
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
        <Button onClick={() => setShowLattice((value) => !value)} disabled={!stage}>
          {showLattice ? "Ukryj kratę" : "Pokaż kratę"}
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
        {benchmark ? (
          <Button onClick={() => setShowBenchmark((value) => !value)}>
            {showBenchmark ? "Ukryj benchmark" : "Pokaż benchmark"}
          </Button>
        ) : null}
      </div>
      {benchmarkRunning ? <p role="status">Przetworzono {benchmarkProgress} ze 100 ziaren.</p> : null}
      {benchmarkError ? <p role="alert">{benchmarkError}</p> : null}
      {benchmark && showBenchmark ? (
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
      {frames[0] ? (
        <>
          <p>Zdania wylosowane na starcie, zanim krok 1 cokolwiek zmieni.</p>
          <div className="play-docs">
            <Doc title="A na starcie" sentences={frames[0].a} />
            <Doc title="B na starcie" sentences={frames[0].b} />
          </div>
        </>
      ) : null}
      {stages.length > 0 ? (
        <ButtonBar
          value={String(cursor)}
          options={stages.map((item, index) => ({
            id: String(index),
            label: `Krok ${index + 1} · ${item.kind === "classify" ? "klasyfikacja" : "M"}`,
          }))}
          onChange={(id) => setCursor(Number(id))}
        />
      ) : null}
      {finished?.done ? <Verdict state={finished} /> : null}
      {showLattice && world && stage ? (
        <Lattice world={world} loop={stage.kind === "classify" ? stage.before : stage.after} />
      ) : null}
      {world && stage ? (
        <StepBody world={world} before={stage.before} after={stage.after} index={cursor + 1} kind={stage.kind} />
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
      {world && world.atoms.length <= 10 ? (
        <table className="grid summary">
          <caption>Wagi par faktów. Średnia tych wag, po jednej parze na fakt z każdego zdania, jest podobieństwem zdań.</caption>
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
