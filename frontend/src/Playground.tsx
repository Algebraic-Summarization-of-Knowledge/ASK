import { useEffect, useState } from "react";
import Button from "./components/Button";
import ButtonBar from "./components/ButtonBar";
import {
  ALGORITHMS,
  DEFAULTS,
  PROTOTYPES,
  decisionThresholds,
  algorithmById,
  activeHeap,
  benchmark,
  decisionFromSimilarity,
  generate,
  gridBeats,
  sentenceSimilarity,
  type GridBeat,
  trace,
  type ArticleFilm,
  type BenchmarkRow,
  type Evaluation,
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
  "empty-b": "Ten artykuł jest wyczerpany.",
  "empty-a": "Źródło jest puste. Nie ma par, więc ten artykuł się zamyka.",
  reject: "Decyzja R urywa całą pętlę. Reszta kopca zostaje poza źródłem.",
};

const SHORT: Record<Label, string> = {
  duplicate: "D",
  fusion: "F",
  new: "A",
  reject: "R",
};

const FIELDS: { key: keyof Params; label: string; step?: number; min?: number; max?: number }[] = [
  { key: "seed", label: "Ziarno" },
  { key: "facts", label: "Liczba zdań" },
  { key: "sentencesA", label: "Liczba zdań w źródle A" },
  { key: "articles", label: "Liczba artykułów, razem ze źródłem", min: 2 },
  { key: "onMin", label: "Podobieństwo, od", step: 0.01, min: -1, max: 1 },
  { key: "onMax", label: "Podobieństwo, do", step: 0.01, min: -1, max: 1 },
];

const DECISION_RANGES: { label: string; from: keyof Params; to: keyof Params }[] = [
  { label: "Duplikat D", from: "duplicateFrom", to: "duplicateTo" },
  { label: "Fuzja F", from: "fusionFrom", to: "fusionTo" },
  { label: "Add A", from: "addFrom", to: "addTo" },
  { label: "Redundant R", from: "rejectFrom", to: "rejectTo" },
];

const FIELD_GROUPS: { title: string; description: string; keys: (keyof Params)[] }[] = [
  {
    title: "Dokumenty",
    description: "Liczba zdań to całość. Tyle, ile wskażesz, ląduje w A jako AS1, AS2, …. Reszta dzieli się na B, C, … jako BS1, CS1. To samo ziarno odtwarza ten sam przykład.",
    keys: ["seed", "facts", "sentencesA", "articles"],
  },
  {
    title: "Podobieństwa zdań",
    description: "Każda para losuje się z tego zakresu. Bazowo od −1 do 1.",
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

type Stage = { before: LoopState; after: LoopState; article: string };

function owner(world: World, id: string | undefined): string {
  if (!id) return "";
  return world.articles?.find((article) => article.sentences.some((sentence) => sentence.id === id))?.id ?? "";
}

function stagesOf(films: ArticleFilm[]): Stage[] {
  return films.flatMap((film) => film.frames.slice(1).map((after, index) => ({
    before: film.frames[index],
    after,
    article: film.article,
  })));
}

function why(selected: LoopState["log"][number]["selected"]): string {
  const pair = `${selected.target} × ${selected.sentence.id}`;
  const value = selected.sim.toFixed(3);
  if (selected.label === "duplicate") {
    return `Największa para to ${pair}, R = ${value}. To D, bo od 0,75 w górę. Kolumna ${selected.sentence.id} znika, a wiersz dostaje dopisek. Liczby w komórkach zostają.`;
  }
  if (selected.label === "fusion") {
    return `Największa para to ${pair}, R = ${value}. To F. Wiersz dostaje dopisek, liczby w tym wierszu zostają, a kolumna ${selected.sentence.id} znika. Siatki nie liczymy od nowa.`;
  }
  if (selected.label === "new") {
    return `Największa para to ${pair}, R = ${value}. To A. ${selected.sentence.id} przechodzi do A jako nowy wiersz. Jego liczby wobec reszty B były już zapisane.`;
  }
  return `Największa para to ${pair}, R = ${value}. To R, bo poniżej −0,25. Pętla staje, a tabela zostaje.`;
}

function PairTable({
  title,
  world,
  rows,
  columns,
  chosen,
}: {
  title: string;
  world: World;
  rows: Sentence[];
  columns: Sentence[];
  chosen: { target: string; sentence: string } | null;
}) {
  if (rows.length === 0 || columns.length === 0) {
    return <p>{title}: tabeli par nie ma, bo A albo B jest puste.</p>;
  }
  return (
    <table className="grid summary play-similarity">
      <caption>{title}</caption>
      <thead>
        <tr>
          <th>A / B</th>
          {columns.map((column) => <th key={column.id}>{column.text}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <th>{row.text}</th>
            {columns.map((column) => {
              const marked = chosen?.target === row.id && chosen.sentence === column.id;
              return (
                <td key={column.id} className={marked ? "chosen" : undefined}>
                  {sentenceSimilarity(world, row.id, column.id).toFixed(3)}
                  {marked ? " ←" : ""}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function HeapList({
  title,
  items,
  markTop,
  thresholds,
}: {
  title: string;
  items: { a: string; b: string; sim: number }[];
  markTop: string | null;
  thresholds: ReturnType<typeof decisionThresholds>;
}) {
  return (
    <div>
      {title ? <h4>{title}</h4> : null}
      {items.length === 0 ? <p>Kopiec jest pusty.</p> : (
        <div className="play-heap-scroll">
        <ol className="play-heap">
          {items.map((item, index) => (
            <li key={`${item.a}-${item.b}`} className={index === 0 && markTop ? "chosen" : undefined}>
              <span>{index + 1}.</span>
              <span>{item.a} × {item.b}</span>
              <span>{item.sim.toFixed(3)}</span>
              <span>{SHORT[decisionFromSimilarity(item.sim, thresholds)]}</span>
              {index === 0 && markTop ? <span>{markTop}</span> : null}
            </li>
          ))}
        </ol>
        </div>
      )}
    </div>
  );
}

function StepBody({ world, before, after, index, article }: {
  world: World;
  before: LoopState;
  after: LoopState;
  index: number;
  article: string;
}) {
  const selected = after.log.length > before.log.length ? after.log[after.log.length - 1].selected : null;
  const thresholds = decisionThresholds(world.params);
  const aAfter = after.aBeforeCleanup ?? after.a;
  const beforeHeap = activeHeap(before);
  const stopped = selected?.label === "reject";
  return (
    <article className="play-step">
      <h3>Krok {index}. {article}</h3>
      {selected ? <p className="play-why">{why(selected)}</p> : <p>{after.stopReason ? STOP_REASONS[after.stopReason] : "Brak wybranej pary."}</p>}
      <p>
        Decyzja: {selected ? LABEL_NAMES[selected.label] : "brak"}.
        {after.stopReason ? ` ${STOP_REASONS[after.stopReason]}` : " Następna klatka zdejmie kolejne maksimum z kopca."}
      </p>
      <div className="play-heaps">
        <HeapList title="Kopiec przed krokiem" items={beforeHeap} markTop="← zdejmowany" thresholds={thresholds} />
        <HeapList
          title={stopped ? "Kopiec zostaje, pętla stoi" : "Kopiec po zdjęciu wierzchołka"}
          items={stopped ? beforeHeap : activeHeap(after)}
          markTop={stopped ? "← tu staje" : null}
          thresholds={thresholds}
        />
      </div>
      <div className="play-film">
        <PairTable
          title="Tabela przed tym krokiem"
          world={world}
          rows={before.a}
          columns={before.b}
          chosen={selected ? { target: selected.target ?? "", sentence: selected.sentence.id } : null}
        />
        <PairTable
          title="Tabela po tym kroku"
          world={world}
          rows={aAfter}
          columns={after.b}
          chosen={null}
        />
      </div>
    </article>
  );
}

function cut(value: number): string {
  const text = Number.isInteger(value) ? value.toFixed(0) : String(value);
  return text.replace("-", "−");
}

function caption(sentence: Sentence): string {
  return sentence.text;
}

function tally(labels: Label[]): string {
  const counts = new Map<Label, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts].map(([label, count]) => (count > 1 ? `${SHORT[label]} × ${count}` : SHORT[label])).join(", ");
}

function heapNote(beat: GridBeat): string {
  if (beat.heap.length === 0) return "Kopiec jest pusty. Nie ma pary do zdjęcia.";
  if (beat.key === "weights" || beat.key === "labels") {
    return "Na górze jest najpodobniejsza para. Duplikaty schodzą całymi kolumnami, zanim kopiec zdejmuje po jednej.";
  }
  if (beat.axisOnly) return "Pary, które zostały po zatrzymaniu. Kolejność jest taka, w jakiej schodziłyby dalej.";
  return "Kolejność zdjęcia. Fuzja poprawia tylko pary swojego wiersza. Add dopisuje pary nowego wiersza. Reszta kopca zostaje.";
}

function HeapPanel({ beat, thresholds }: { beat: GridBeat; thresholds: ReturnType<typeof decisionThresholds> }) {
  return (
    <div className="play-heap-panel">
      <h4>Kopiec</h4>
      <p>{heapNote(beat)}</p>
      {beat.heap.length === 0 ? null : (
        <HeapList title="" items={beat.heap} markTop="wierzchołek" thresholds={thresholds} />
      )}
    </div>
  );
}

function GridBeatView({ world, beat }: { world: World; beat: GridBeat }) {
  const thresholds = decisionThresholds(world.params);
  if (beat.axisOnly) {
    return (
      <article className="play-step">
        <h3>{beat.title}</h3>
        <p className="play-why">{beat.why}</p>
        <div className="play-beat">
          <ol className="play-doc">
            {beat.rows.map((row) => <li key={row.id}><strong>{row.text}</strong></li>)}
          </ol>
          <HeapPanel beat={beat} thresholds={thresholds} />
        </div>
      </article>
    );
  }
  return (
    <article className="play-step">
      <h3>{beat.title}</h3>
      <p className="play-why">{beat.why}</p>
      {beat.rows.length === 0 || beat.columns.length === 0 ? (
        <div className="play-beat">
          <p>Tabeli par nie ma. Zostają wiersze źródła.</p>
          <HeapPanel beat={beat} thresholds={thresholds} />
        </div>
      ) : (
        <div className="play-beat">
        <div className="play-scroll">
          <table className="grid summary play-similarity">
            <caption>Y to źródło, X to reszta.</caption>
            <thead>
              <tr>
                <th>Y / X</th>
                {beat.columns.map((column) => <th key={column.id}>{caption(column)}</th>)}
              </tr>
            </thead>
            <tbody>
              {beat.rows.map((row) => (
                <tr key={row.id} className={beat.chosen?.row === row.id ? "chosen" : undefined}>
                  <th>{caption(row)}</th>
                  {beat.columns.map((column) => {
                    const sim = sentenceSimilarity(world, row.id, column.id, beat.matrix);
                    const marked = beat.chosen?.row === row.id && beat.chosen.column === column.id;
                    return (
                      <td key={column.id} className={marked ? "chosen play-cell" : "play-cell"}>
                        {beat.labels ? <small>{SHORT[decisionFromSimilarity(sim, thresholds)]}</small> : null}
                        {sim.toFixed(2)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <HeapPanel beat={beat} thresholds={thresholds} />
        </div>
      )}
    </article>
  );
}

function Doc({ title, sentences }: { title: string; sentences: Sentence[] }) {
  return (
    <div>
      <h3>{title}</h3>
      {sentences.length === 0 ? (
        <p>pusto</p>
      ) : (
        <ul className="play-doc">
          {sentences.map((sentence) => (
            <li key={sentence.id}>
              <strong>{sentence.text}</strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Playground({ hidden = false }: { hidden?: boolean }) {
  const [params, setParams] = useState<Params>(DEFAULTS);
  const [algorithmId, setAlgorithmId] = useState(ALGORITHMS[0].id);
  const [world, setWorld] = useState<World | null>(null);
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [films, setFilms] = useState<ArticleFilm[]>([]);
  const [beats, setBeats] = useState<GridBeat[]>([]);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [bench, setBench] = useState<BenchmarkRow | null>(null);
  const [benchBusy, setBenchBusy] = useState(false);

  function set<K extends keyof Params>(key: K, value: Params[K]) {
    setParams((current) => ({ ...current, [key]: value }));
  }

  function open(nextWorld: World, nextAlgorithm = algorithmId) {
    const traced = trace(nextWorld, algorithmById(nextAlgorithm));
    setWorld(nextWorld);
    setEvaluation(traced.evaluation);
    setFilms(traced.films);
    setBeats(algorithmById(nextAlgorithm).id === "dfar" ? gridBeats(nextWorld) : []);
    setCursor(0);
    setPlaying(false);
  }

  const beat = beats[cursor] ?? null;
  const algorithm = algorithmById(algorithmId);
  const thresholds = decisionThresholds(params);

  useEffect(() => {
    if (!playing) return;
    if (cursor >= beats.length - 1) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setCursor((current) => current + 1), 900);
    return () => window.clearTimeout(timer);
  }, [playing, cursor, beats.length]);

  function play() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (beats.length === 0) return;
    if (cursor >= beats.length - 1) setCursor(0);
    setPlaying(true);
  }

  return (
    <section className="panel wide playground" hidden={hidden}>
      <header className="play-heading">
        <h2>Playground symboliczny</h2>
        <p>Fakt to całe zdanie. Film pokazuje siatkę źródła na Y i reszty na X, i jak ta tabela zmienia się po każdym kroku.</p>
      </header>
      <details className="play-help">
        <summary>Wyjaśnienie procesu i decyzji D / F / A / R</summary>
        <div className="play-help-body">
          <ol className="play-process">
            <li>
              <strong>Tworzymy zdania.</strong> Każde zdanie jest jednym faktem.
              To samo ziarno daje ten sam przykład.
            </li>
            <li>
              <strong>Siatka to Y × X.</strong> Wiersze są zdaniami źródła, kolumny zdaniami z reszty. W komórce jest waga pary.
            </li>
            <li>
              <strong>Zmienia się tylko to, co ruszyliśmy.</strong> Duplikat usuwa kolumnę. Fuzja przelicza cały swój wiersz. Add dopisuje wiersz z liczb, które już były.
            </li>
            <li>
              <strong>Najpierw etykiety, potem duplikaty.</strong> D, F, A i R wchodzą w róg każdej komórki. Jedno D w kolumnie zdejmuje całą kolumnę. Wiersz źródła zostaje bez dopisku, a w ciągu na końcu duplikat jest opisany jako BS1 (AS4).
            </li>
            <li>
              <strong>Potem każdy krok to fuzja albo add.</strong> F dokleja kolumnę do wiersza i losuje cały ten wiersz od nowa. A dopisuje nowy wiersz z liczb, które już były. Na końcu zostaje oś Y.
            </li>
            <li>
              <strong>Koniec jest ciągiem.</strong> Długa legenda źródła zostaje przepisana na zdania ze znakiem: zostało, doszło, scalone, duplikat albo odrzucone.
            </li>
          </ol>
          <table className="grid summary">
            <caption>Funkcja decyzyjna</caption>
            <thead><tr><th>Podobieństwo R(a,b)</th><th>Decyzja</th></tr></thead>
            <tbody>
              <tr><td>[{cut(thresholds.duplicate.from)}; {cut(thresholds.duplicate.to)}]</td><td>D - duplicate</td></tr>
              <tr><td>[{cut(thresholds.fusion.from)}; {cut(thresholds.fusion.to)}]</td><td>F - fusion</td></tr>
              <tr><td>[{cut(thresholds.add.from)}; {cut(thresholds.add.to)}]</td><td>A - add</td></tr>
              <tr><td>[{cut(thresholds.reject.from)}; {cut(thresholds.reject.to)}]</td><td>R - redundant, przerwanie całej pętli</td></tr>
            </tbody>
          </table>
        </div>
      </details>
      <section className="play-card" aria-labelledby="play-settings-title">
        <header className="play-heading">
          <h2 id="play-settings-title">1. Ustawienia</h2>
          <p>Zmiany pól wchodzą po kolejnym Generuj.</p>
        </header>
        {FIELD_GROUPS.map((group) => (
          <fieldset className="play-fieldset" key={group.title}>
            <legend>{group.title}</legend>
            <p>{group.description}</p>
            <div className="play-fields">
              {group.keys.map((key) => {
                const field = FIELDS.find((item) => item.key === key)!;
                return (
                  <Field
                    key={key}
                    label={field.label}
                    step={field.step}
                    min={field.min}
                    max={field.max}
                    value={params[key] as number}
                    onChange={(value) => set(key, value as Params[typeof key])}
                  />
                );
              })}
            </div>
          </fieldset>
        ))}
        <fieldset className="play-fieldset">
          <legend>Zakresy decyzji</legend>
          <p>Każda decyzja ma własny zakres od–do. Bazowo duplikat 0,9–1, fuzja 0–0,9, add −0,9–0, redundant −1–−0,9. Gdy zakresy nachodzą na siebie, wygrywa wcześniejsza: D, potem F, potem A, potem R. Liczba poza wszystkimi zakresami jest R. Jeśli od jest większe niż do, Generuj zamienia końce.</p>
          <div className="play-ranges">
            {DECISION_RANGES.map((range) => (
              <div className="play-range" key={range.label}>
                <span>{range.label}</span>
                <Field
                  label="od"
                  step={0.01}
                  min={-1}
                  max={1}
                  value={params[range.from] as number}
                  onChange={(value) => set(range.from, value as Params[typeof range.from])}
                />
                <Field
                  label="do"
                  step={0.01}
                  min={-1}
                  max={1}
                  value={params[range.to] as number}
                  onChange={(value) => set(range.to, value as Params[typeof range.to])}
                />
              </div>
            ))}
          </div>
        </fieldset>
        <div className="play-actions">
          <span>Reguła</span>
          <ButtonBar
            value={algorithmId}
            options={ALGORITHMS.map((item) => ({ id: item.id, label: item.label }))}
            onChange={(id) => {
              setAlgorithmId(id);
              setBench(null);
              if (world) open(world, id);
            }}
          />
        </div>
        <div className="play-actions">
          <Button className="play-generate" onClick={() => {
            const next = generate(params);
            setParams(next.params);
            open(next);
          }}>Generuj</Button>
          {PROTOTYPES.map((item) => (
            <Button key={item.id} onClick={() => open(item.build())}>{item.label}</Button>
          ))}
          <Button
            onClick={() => {
              if (benchBusy) return;
              setBenchBusy(true);
              setBench(null);
              void benchmark(params, undefined, algorithm).then((row) => {
                setBench(row);
                setBenchBusy(false);
              });
            }}
          >
            {benchBusy ? "Liczę 100 ziaren" : "Oceń 100 ziaren"}
          </Button>
        </div>
        {bench ? (
          <p>
            Reguła {algorithm.label}, 100 ziaren. Średnia nagroda {bench.meanReward.toFixed(2)}. Warunek pełnego sukcesu spełnia {bench.successPercent.toFixed(0)}% przebiegów.
          </p>
        ) : null}
      </section>
      {world && evaluation ? (
        <section className="play-card" aria-labelledby="play-history-title">
          <header className="play-heading">
            <h2 id="play-history-title">2. Film tabeli</h2>
            <p>
              Reguła {algorithm.label}. Y to zdania źródła, X to reszta. Najpierw etykiety, potem znikają duplikaty, potem każda fuzja i każdy add.
              {beats.length === 0 ? " Ta reguła nie rusza siatki." : playing ? " Film idzie." : " Możesz iść krokami albo puścić film."}
            </p>
          </header>
          {evaluation.cells.length > 0 ? (
            <div className="play-scroll">
              <table className="grid summary">
                <caption>Ile decyzji spadło na zdania każdego artykułu.</caption>
                <thead>
                  <tr>
                    <th>A / reszta</th>
                    {evaluation.cells.map((cell) => <th key={cell.article}>{cell.article}</th>)}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>A</th>
                    {evaluation.cells.map((cell) => (
                      <td key={cell.article}>
                        {cell.stop === "kept" ? "zostaw" : tally(cell.decisions) || "brak"}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          ) : null}
          <details className="play-detail">
            <summary>Zdania przed pierwszym krokiem</summary>
            <div className="play-docs">
              {(world.articles ?? []).map((article) => (
                <Doc key={article.id} title={article.id === "A" ? "A · źródło" : article.id} sentences={article.sentences} />
              ))}
            </div>
          </details>
          {beats.length > 0 ? (
            <div className="play-actions">
              <Button onClick={play} aria-pressed={playing}>
                {playing ? "Zatrzymaj" : "Symuluj"}
              </Button>
              <span>{beat?.title ?? "Krok"} · {Math.min(cursor + 1, beats.length)} z {beats.length}</span>
            </div>
          ) : <p>Ta reguła nie rusza siatki. Zostaje źródło.</p>}
          {beats.length > 0 ? (
            <ButtonBar
              value={String(cursor)}
              options={beats.map((item, index) => ({
                id: String(index),
                label: item.title,
              }))}
              onChange={(id) => {
                setPlaying(false);
                setCursor(Number(id));
              }}
            />
          ) : null}
          {beat ? <GridBeatView world={world} beat={beat} /> : null}
        </section>
      ) : <p className="play-empty">Ustaw parametry i kliknij Generuj.</p>}
      {evaluation ? (
        <section className="play-card play-result" aria-labelledby="play-result-title">
          <header className="play-heading">
            <h2 id="play-result-title">3. Ciąg oznaczonych zdań</h2>
            <p>To jest źródło po całym przebiegu, zapisane po kolei. Długa legenda tabeli nie jest tu powtarzana.</p>
          </header>
          <ol className="play-marks">
            {evaluation.marks.map((mark) => (
              <li key={`${mark.mark}-${mark.id}`}>
                <span className="play-mark">{mark.mark}</span>
                <span>{mark.text}{mark.note ? `. ${mark.note}` : ""}</span>
              </li>
            ))}
          </ol>
          <p>
            Nagroda {evaluation.score.reward.toFixed(2)}.
          </p>
          <p>
            Nagroda to udział zdań, które zostały pokryte w źródle.
          </p>
        </section>
      ) : null}
      {world && world.sentences.length <= 12 ? (
        <details className="play-detail play-card">
          <summary>Macierz z generacji</summary>
          <div className="play-scroll">
          <table className="grid summary">
            <caption>Macierz z generacji. Późniejsza fuzja losuje od nowa tylko swój wiersz.</caption>
            <thead>
              <tr>
                <th />
                {world.sentences.map((sentence) => <th key={sentence.id}>{caption(sentence)}</th>)}
              </tr>
            </thead>
            <tbody>
              {world.sentences.map((row, i) => (
                <tr key={row.id}>
                  <th>{caption(row)}</th>
                  {world.matrix[i].map((value, j) => (
                    <td key={world.sentences[j].id}>{value.toFixed(2)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </details>
      ) : null}
    </section>
  );
}
