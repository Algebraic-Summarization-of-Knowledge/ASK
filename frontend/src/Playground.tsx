import { useState } from "react";
import Button from "./components/Button";
import ButtonBar from "./components/ButtonBar";
import {
  DEFAULTS,
  DECISION_THRESHOLDS,
  generate,
  showAtoms,
  similarityDetail,
  start,
  step,
  type Label,
  type LoopState,
  type Params,
  type Sentence,
  type World,
} from "./loop";

const LABEL_NAMES: Record<Label, string> = {
  duplicate: "D - duplicate",
  fusion: "F - fusion",
  new: "A - add",
  reject: "R - reject",
};

const STOP_REASONS = {
  "empty-b": "B jest puste - koniec pętli.",
  "empty-a": "A jest puste. Brak par do porównania - pętla zatrzymana.",
  reject: "Decyzja R zatrzymała pętlę. Niewykorzystane fakty pozostają w B.",
};

const FIELDS: { key: keyof Params; label: string; step?: number; min?: number; max?: number }[] = [
  { key: "seed", label: "Ziarno" },
  { key: "facts", label: "Liczba właściwych atomów (f)" },
  { key: "infects", label: "Liczba atomów szumu (x)" },
  { key: "sentencesA", label: "Liczba zdań w A" },
  { key: "sentencesB", label: "Liczba zdań w B" },
  { key: "sentenceMin", label: "Atomy w zdaniu, od" },
  { key: "sentenceMax", label: "Atomy w zdaniu, do" },
  { key: "pInfect", label: "Prawdopodobieństwo szumu w B (0,25 = 25% szans, że losowane zdanie B będzie szumem)", step: 0.05 },
  { key: "onMin", label: "Podobieństwo faktów, od (dolna granica losowanych podobieństw między różnymi atomami f)", step: 0.01, min: -1, max: 1 },
  { key: "onMax", label: "Podobieństwo faktów, do (górna granica losowanych podobieństw między różnymi atomami f; atom do siebie ma 1)", step: 0.01, min: -1, max: 1 },
  { key: "infectSim", label: "Podobieństwo atomów szumu (wartość dla par z atomem x; poniżej -0,25 prowadzi do R, atom do siebie ma 1)", step: 0.01, min: -1, max: 1 },
];

const FIELD_GROUPS: { title: string; description: string; keys: (keyof Params)[] }[] = [
  {
    title: "Dokumenty i informacje",
    description: "A uzupełniamy informacjami z B. To samo ziarno odtwarza ten sam przykład.",
    keys: ["seed", "facts", "sentencesA", "sentencesB", "sentenceMin", "sentenceMax"],
  },
  {
    title: "Szum w B",
    description: "Atomy x to informacje, które nie powinny trafić do A. Prawdopodobieństwo podaj od 0 do 1.",
    keys: ["infects", "pInfect", "infectSim"],
  },
  {
    title: "Podobieństwa właściwych atomów",
    description: "Zakres losowanych wartości od -1 do 1. Progi decyzji są stałe i opisane powyżej.",
    keys: ["onMin", "onMax"],
  },
];

function Field({
  label,
  value,
  step = 1,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="play-field">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={Number.isFinite(value) ? value : 0}
        onChange={(event) => onChange(event.target.value === "" ? 0 : Number(event.target.value))}
      />
    </label>
  );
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

type Stage = { before: LoopState; after: LoopState };

function stagesOf(frames: LoopState[]): Stage[] {
  return frames.slice(1).map((after, index) => ({ before: frames[index], after }));
}

function StepBody({ world, before, after, index }: {
  world: World;
  before: LoopState;
  after: LoopState;
  index: number;
}) {
  const selected = after.log.length > before.log.length ? after.log[after.log.length - 1].selected : null;
  const dropped = (after.aBeforeCleanup ?? []).filter((sentence) => !after.a.some((kept) => kept.id === sentence.id));
  return (
    <article className="play-step">
      <h3>Krok {index}. Wybór pary i jedna operacja.</h3>
      <p>
        Porównania A × B: {before.a.length * before.b.length}.
      </p>
      {selected ? (
        <>
          <p>
            <strong>Wybrana para: {selected.target} × {selected.sentence.id}</strong>, R = {selected.sim.toFixed(3)}.
            Decyzja: <strong>{LABEL_NAMES[selected.label]}</strong>. {selected.because}
          </p>
          <p>
            {selected.label === "duplicate" ? "Usuwamy wyłącznie wybrany duplikat z B."
              : selected.label === "reject" ? "Kończymy przetwarzanie B, pozostawiając jego zawartość bez zmian."
              : selected.label === "fusion" ? "Scalamy wybraną parę w A i usuwamy wykorzystane zdanie z B."
              : "Dodajemy wybrane zdanie na końcu A i usuwamy je z B."}
            {after.stopReason ? ` ${STOP_REASONS[after.stopReason]}` : " Następny krok obliczy podobieństwa dla aktualnego A i B."}
          </p>
        </>
      ) : <p>{after.stopReason ? STOP_REASONS[after.stopReason] : "Brak wybranej pary."}</p>}
      {before.a.length > 0 && before.b.length > 0 ? (
        <table className="grid summary play-similarity">
          <caption>Podobieństwa wszystkich par przed operacją. Zaznaczona para ma globalne maksimum.</caption>
          <thead><tr><th>B / A</th>{before.a.map(a => <th key={a.id}>{a.id}</th>)}</tr></thead>
          <tbody>{before.b.map(b => (
            <tr key={b.id}>
              <th>{b.id} ({showAtoms(b.atoms)})</th>
              {before.a.map(a => (
                <td key={a.id} className={selected?.target === a.id && selected.sentence.id === b.id ? "chosen" : undefined}>
                  {similarityDetail(world, a.atoms, b.atoms).sim.toFixed(3)}
                  {selected?.target === a.id && selected.sentence.id === b.id ? " ← wybrana" : ""}
                </td>
              ))}
            </tr>
          ))}</tbody>
        </table>
      ) : null}
      {selected ? (
        <SentenceStar center={selected.sentence} leaves={before.a.map(a => ({
          sentence: a,
          sim: similarityDetail(world, a.atoms, selected.sentence.atoms).sim,
          best: a.id === selected.target,
        }))} />
      ) : null}
      <div className="play-docs">
        <Doc title="A przed operacją" sentences={before.a} />
        <Doc title="B przed operacją" sentences={before.b} />
        <Doc title="A po operacji" sentences={after.a} />
        <Doc title="B po operacji" sentences={after.b} />
      </div>
      {after.done ? <p>
        {dropped.length > 0
          ? `Końcowe sprzątanie usuwa zdania zawarte w innych zdaniach: ${dropped.map(s => s.id).join(", ")}.`
          : "Końcowe sprzątanie nie usuwa żadnego zdania."}
      </p> : null}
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
                ? `Z kolejki wypadło: ${turn.removed.join(", ") || "nic"}. Weszło: ${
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
    return generated;
  }

  const stages = stagesOf(frames);
  const stage = stages[cursor] ?? null;
  const finished = frames.length > 0 ? frames[frames.length - 1] : null;

  return (
    <section className="panel wide playground" hidden={hidden}>
      <header className="play-heading">
        <h2>Playground symboliczny</h2>
        <p>Ustaw dane, wygeneruj przykład i prześledź, jak informacje przechodzą z B do A.</p>
      </header>
      <details className="play-help">
        <summary>Wyjaśnienie procesu i decyzji D / F / A / R</summary>
        <div className="play-help-body">
          <h3>Co się dzieje po kliknięciu "Generuj"?</h3>
      <ol className="play-process">
        <li>
          <strong>Tworzymy dane symboliczne.</strong> Losujemy dokument A, który będziemy uzupełniać, oraz dokument B
          z informacjami do rozpatrzenia. Zdania zawierają atomy: f1, f2... to właściwe informacje, a x1, x2... to szum,
          który nie powinien trafić do A. To samo ziarno i ustawienia dają te same dane.
        </li>
        <li>
          <strong>Losujemy macierz podobieństw atomów.</strong> Jej wartości mieszczą się w zakresie od −1 do 1
          i nie zmieniają się podczas przebiegu.
        </li>
        <li>
          <strong>Porównujemy wszystkie pary zdań A × B.</strong> Podobieństwo R(a,b) liczymy jako średnią
          z macierzy dla wszystkich par atomów, po jednym z każdego zdania. Tak obecnie działa model symboliczny.
        </li>
        <li>
          <strong>Wybieramy jedną parę o największym podobieństwie.</strong>
        </li>
        <li>
          <strong>Wykonujemy jedną decyzję według tabeli poniżej.</strong> D usuwa wybrany element z B.
          F łączy atomy wybranej pary w zdaniu A i usuwa wykorzystany element z B.
          A dopisuje wybrane zdanie do dokumentu A i usuwa je z B.
          R zatrzymuje całą pętlę, pozostawiając zawartość B bez zmian.
        </li>
        <li>
          <strong>Ponawiamy porównania dla aktualnych A i B.</strong> Powtarzamy kroki 3-5 do opróżnienia B
          albo decyzji R. Przy pustym A zatrzymujemy się, bo nie ma par do porównania.
        </li>
        <li>
          <strong>Sprzątamy dokument A.</strong> Usuwamy zdania, których wszystkie atomy zawiera inne zdanie.
          Z identycznych zdań zachowujemy pierwsze.
        </li>
        <li>
          <strong>Oceniamy wynik.</strong> Sukces oznacza zachowanie wszystkich właściwych informacji
          z początkowych A i B, brak szumu w A i brak redundantnych zdań.
          Szum pozostawiony w B po decyzji R nie oznacza porażki.
        </li>
        <li>
          <strong>Przeglądasz obliczoną historię.</strong> Przyciski "Krok 1", "Krok 2"... pokazują podobieństwa,
          wybraną parę, decyzję oraz stan A i B przed operacją i po niej. "Generuj" oblicza cały przebieg od razu.
        </li>
      </ol>
      <table className="grid summary">
        <caption>Funkcja decyzyjna według przedziałów z kartki</caption>
        <thead><tr><th>Podobieństwo R(a,b)</th><th>Decyzja</th></tr></thead>
        <tbody>
          <tr><td>[{DECISION_THRESHOLDS.duplicate}; 1]</td><td>D - duplicate</td></tr>
          <tr><td>[{DECISION_THRESHOLDS.fusion}; {DECISION_THRESHOLDS.duplicate})</td><td>F - fusion</td></tr>
          <tr><td>[{DECISION_THRESHOLDS.add}; {DECISION_THRESHOLDS.fusion})</td><td>A - add</td></tr>
          <tr><td>[−1; {DECISION_THRESHOLDS.add})</td><td>R - reject, zatrzymanie pętli</td></tr>
        </tbody>
      </table>
        </div>
      </details>
      <section className="play-card" aria-labelledby="play-settings-title">
        <header className="play-heading">
          <h2 id="play-settings-title">1. Ustawienia generowania</h2>
          <p>Zmiany pól zostaną zastosowane po ponownym kliknięciu "Generuj".</p>
        </header>
      {params.infectSim >= DECISION_THRESHOLDS.add || params.onMin < DECISION_THRESHOLDS.add ? (
        <p>
          Wybrane ustawienia mogą prowadzić do przyjęcia szumu lub odrzucenia właściwych faktów.
        </p>
      ) : null}
      {FIELD_GROUPS.map(group => (
        <fieldset className="play-fieldset" key={group.title}>
          <legend>{group.title}</legend>
          <p>{group.description}</p>
          <div className="play-fields">
            {group.keys.map(key => {
              const field = FIELDS.find(field => field.key === key)!;
              return <Field
                key={key}
                label={field.label}
                step={field.step}
                min={field.min}
                max={field.max}
                value={params[key] as number}
                onChange={(value) => set(key, value as Params[typeof key])}
              />;
            })}
          </div>
        </fieldset>
      ))}
        <label className="play-field play-check">
          <span>Zapewnij obecność wszystkich właściwych atomów w początkowych A i B</span>
          <input
            type="checkbox"
            checked={params.coverAll}
            onChange={(event) => set("coverAll", event.target.checked)}
          />
        </label>
      <div className="play-actions">
        <Button className="play-generate" onClick={() => build()}>Generuj</Button>
      </div>
      </section>
      {world ? (
      <section className="play-card" aria-labelledby="play-history-title">
        <header className="play-heading">
          <h2 id="play-history-title">2. Przebieg krok po kroku</h2>
          <p>Przykład dla ziarna {world.params.seed}. Wybierz krok, żeby zobaczyć jego operację i zmianę dokumentów.</p>
        </header>
      {frames[0] ? (
        <details className="play-detail">
          <summary>Dokumenty A i B przed pierwszym krokiem</summary>
          <div className="play-docs">
            <Doc title="A na starcie" sentences={frames[0].a} />
            <Doc title="B na starcie" sentences={frames[0].b} />
          </div>
        </details>
      ) : null}
      {stage ? (
        <div className="play-actions">
          <Button onClick={() => setShowLattice((value) => !value)} aria-expanded={showLattice}>
            {showLattice ? "Ukryj tabelę atomów" : "Pokaż tabelę atomów po tym kroku"}
          </Button>
        </div>
      ) : null}
      {stages.length > 0 ? (
        <ButtonBar
          value={String(cursor)}
          options={stages.map((_, index) => ({
            id: String(index),
            label: `Krok ${index + 1}`,
          }))}
          onChange={(id) => setCursor(Number(id))}
        />
      ) : null}
      {showLattice && world && stage ? (
        <Lattice world={world} loop={stage.after} />
      ) : null}
      {world && stage ? (
        <StepBody world={world} before={stage.before} after={stage.after} index={cursor + 1} />
      ) : null}
      </section>
      ) : <p className="play-empty">Ustaw parametry i kliknij "Generuj", aby zobaczyć pierwszy przebieg.</p>}
      {finished?.done ? (
        <section className="play-card play-result" aria-labelledby="play-result-title">
          <header className="play-heading">
            <h2 id="play-result-title">3. Wynik całego przebiegu</h2>
            <p>To stan po zakończeniu wszystkich {finished.iteration} tur, niezależnie od wybranego wyżej kroku.</p>
          </header>
          <Doc title="Końcowy dokument A" sentences={finished.a} />
        </section>
      ) : null}
      {world && world.atoms.length <= 10 ? (
        <details className="play-detail play-card">
          <summary>Macierz podobieństw atomów użyta w tym przebiegu</summary>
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
        </details>
      ) : null}
    </section>
  );
}
