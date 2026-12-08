export type SentenceKind = "fact" | "noise";

export type Sentence = { id: string; kind: SentenceKind; text: string; carries: string[] };

export type Params = {
  seed: number;
  facts: number;
  infects: number;
  sentencesA: number;
  sentencesB: number;
  pInfect: number;
  onMin: number;
  onMax: number;
  coverAll: boolean;
  articles: number;
  duplicateFrom: number;
  duplicateTo: number;
  fusionFrom: number;
  fusionTo: number;
  addFrom: number;
  addTo: number;
  rejectFrom: number;
  rejectTo: number;
};

export type Label = "duplicate" | "new" | "fusion" | "reject";

export type Range = { from: number; to: number };

export type Thresholds = { duplicate: Range; fusion: Range; add: Range; reject: Range };

export const DECISION_THRESHOLDS: Thresholds = {
  duplicate: { from: 0.9, to: 1 },
  fusion: { from: 0, to: 0.9 },
  add: { from: -0.9, to: 0 },
  reject: { from: -1, to: -0.9 },
};

export type Decision = {
  sentence: Sentence;
  label: Label;
  sim: number;
  target: string | null;
  action: string;
  because: string;
};

export type Applied = {
  label: "new" | "fusion";
  sentence: string;
  carries: string[];
  target: string | null;
};

export type Iteration = {
  selected: Decision;
  removed: string[];
  applied: Applied[];
};

export type PairRef = { a: string; b: string; sim: number };

export type Article = { id: string; sentences: Sentence[] };

export type World = {
  params: Params;
  sentences: Sentence[];
  matrix: number[][];
  initialA: Sentence[];
  initialB: Sentence[];
  articles?: Article[];
};

export type LoopState = {
  world: World;
  a: Sentence[];
  aBeforeCleanup: Sentence[] | null;
  b: Sentence[];
  iteration: number;
  done: boolean;
  log: Iteration[];
  comparisons: number;
  heap: PairRef[];
  heapAt: Map<string, number>;
  matrix: number[][];
  stopReason: "empty-b" | "empty-a" | "reject" | null;
};

export type Assessment = {
  target: string[];
  covered: string[];
  missing: string[];
  infectIn: string[];
  redundant: string[];
  leftover: string[];
  success: boolean;
  iterations: number;
  comparisons: number;
};

export type BenchmarkRow = {
  runs: number;
  meanComparisons: number;
  meanIterations: number;
  successPercent: number;
  successBeforeCleanupPercent: number;
  meanRedundantBeforeCleanup: number;
  meanRedundantAfterCleanup: number;
  meanReward: number;
  meanPenalty: number;
  meanScore: number;
};

export const DEFAULTS: Params = {
  seed: 1,
  facts: 5,
  infects: 2,
  sentencesA: 4,
  sentencesB: 6,
  pInfect: 0.25,
  onMin: -1,
  onMax: 1,
  coverAll: true,
  articles: 3,
  duplicateFrom: DECISION_THRESHOLDS.duplicate.from,
  duplicateTo: DECISION_THRESHOLDS.duplicate.to,
  fusionFrom: DECISION_THRESHOLDS.fusion.from,
  fusionTo: DECISION_THRESHOLDS.fusion.to,
  addFrom: DECISION_THRESHOLDS.add.from,
  addTo: DECISION_THRESHOLDS.add.to,
  rejectFrom: DECISION_THRESHOLDS.reject.from,
  rejectTo: DECISION_THRESHOLDS.reject.to,
};

function rangeOf(from: number, to: number): Range {
  const low = clamp(Number.isFinite(from) ? from : 0, -1, 1);
  const high = clamp(Number.isFinite(to) ? to : 0, -1, 1);
  return low <= high ? { from: low, to: high } : { from: high, to: low };
}

export function decisionThresholds(params: Pick<Params, "duplicateFrom" | "duplicateTo" | "fusionFrom" | "fusionTo" | "addFrom" | "addTo" | "rejectFrom" | "rejectTo">): Thresholds {
  return {
    duplicate: rangeOf(params.duplicateFrom, params.duplicateTo),
    fusion: rangeOf(params.fusionFrom, params.fusionTo),
    add: rangeOf(params.addFrom, params.addTo),
    reject: rangeOf(params.rejectFrom, params.rejectTo),
  };
}

function covers(sim: number, range: Range): boolean {
  return sim >= range.from && sim <= range.to;
}

function rangeText(range: Range): string {
  return `${range.from} ≤ R ≤ ${range.to}`;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function sanitize(params: Params): Params {
  const facts = Math.max(1, Math.round(params.facts));
  const onMin = clamp(params.onMin, -1, 1);
  const onMax = clamp(Math.max(params.onMax, onMin), -1, 1);
  const thresholds = decisionThresholds(params);
  return {
    ...params,
    seed: Math.round(params.seed) || 1,
    facts,
    infects: Math.max(0, Math.round(params.infects)),
    sentencesA: Math.max(1, Math.min(Math.round(params.sentencesA), facts)),
    sentencesB: Math.max(1, Math.round(params.sentencesB)),
    pInfect: clamp(params.pInfect, 0, 1),
    onMin,
    onMax,
    articles: Math.max(2, Math.round(params.articles) || 2),
    duplicateFrom: thresholds.duplicate.from,
    duplicateTo: thresholds.duplicate.to,
    fusionFrom: thresholds.fusion.from,
    fusionTo: thresholds.fusion.to,
    addFrom: thresholds.add.from,
    addTo: thresholds.add.to,
    rejectFrom: thresholds.reject.from,
    rejectTo: thresholds.reject.to,
  };
}

function take<T>(rng: () => number, items: T[]): T | undefined {
  if (items.length === 0) return undefined;
  return items.splice(Math.floor(rng() * items.length), 1)[0];
}

function subset(left: string[], right: string[]): boolean {
  const have = new Set(right);
  return left.every((atom) => have.has(atom));
}

function union(left: string[], right: string[]): string[] {
  return [...new Set([...left, ...right])].sort();
}

function cloneSentence(sentence: Sentence): Sentence {
  return { ...sentence, carries: [...sentence.carries] };
}

function indexOf(sentences: Sentence[]): Map<string, number> {
  return new Map(sentences.map((sentence, index) => [sentence.id, index]));
}

export function sentenceSimilarity(world: World, leftId: string, rightId: string, matrix: number[][] = world.matrix): number {
  const index = indexOf(world.sentences);
  const left = index.get(leftId);
  const right = index.get(rightId);
  if (left === undefined || right === undefined) return 0;
  return matrix[left][right];
}

function cloneMatrix(matrix: number[][]): number[][] {
  return matrix.map((row) => row.slice());
}

export function decisionFromSimilarity(sim: number, thresholds: Thresholds = DECISION_THRESHOLDS): Label {
  if (!Number.isFinite(sim) || sim < -1 || sim > 1) {
    throw new RangeError("Similarity must be a finite number between -1 and 1.");
  }
  if (covers(sim, thresholds.duplicate)) return "duplicate";
  if (covers(sim, thresholds.fusion)) return "fusion";
  if (covers(sim, thresholds.add)) return "new";
  if (covers(sim, thresholds.reject)) return "reject";
  return "reject";
}

function decidePair(sentence: Sentence, target: Sentence, sim: number, params: Params): Decision {
  const thresholds = decisionThresholds(params);
  const label = decisionFromSimilarity(sim, thresholds);
  const rules = {
    duplicate: { action: "Usunąć duplikat z B", range: rangeText(thresholds.duplicate) },
    fusion: { action: "Dołączyć zdanie do wybranego wiersza A i usunąć je z B", range: rangeText(thresholds.fusion) },
    new: { action: "Dopisać zdanie jako nowy wiersz A i usunąć je z B", range: rangeText(thresholds.add) },
    reject: { action: "Zatrzymać pętlę i zostawić B", range: rangeText(thresholds.reject) },
  };
  return {
    sentence,
    target: target.id,
    sim,
    label,
    action: rules[label].action,
    because: `Podobieństwo ${sim} spełnia warunek ${rules[label].range}.`,
  };
}

function better(left: PairRef, right: PairRef): boolean {
  if (left.sim !== right.sim) return left.sim > right.sim;
  if (left.a !== right.a) return left.a < right.a;
  return left.b < right.b;
}

type WorkingHeap = { items: PairRef[]; at: Map<string, number> };

function pairKey(a: string, b: string): string {
  return `${a}\0${b}`;
}

function swap(heap: WorkingHeap, left: number, right: number) {
  const first = heap.items[left];
  const second = heap.items[right];
  heap.items[left] = second;
  heap.items[right] = first;
  heap.at.set(pairKey(second.a, second.b), left);
  heap.at.set(pairKey(first.a, first.b), right);
}

function siftUp(heap: WorkingHeap, index: number) {
  let cursor = index;
  while (cursor > 0) {
    const parent = Math.floor((cursor - 1) / 2);
    if (!better(heap.items[cursor], heap.items[parent])) break;
    swap(heap, cursor, parent);
    cursor = parent;
  }
}

function siftDown(heap: WorkingHeap, index: number) {
  let cursor = index;
  while (cursor * 2 + 1 < heap.items.length) {
    let child = cursor * 2 + 1;
    if (child + 1 < heap.items.length && better(heap.items[child + 1], heap.items[child])) child += 1;
    if (!better(heap.items[child], heap.items[cursor])) break;
    swap(heap, cursor, child);
    cursor = child;
  }
}

function heapPush(heap: WorkingHeap, item: PairRef) {
  heap.items.push(item);
  heap.at.set(pairKey(item.a, item.b), heap.items.length - 1);
  siftUp(heap, heap.items.length - 1);
}

function heapRemoveAt(heap: WorkingHeap, index: number) {
  const lastIndex = heap.items.length - 1;
  const removed = heap.items[index];
  heap.at.delete(pairKey(removed.a, removed.b));
  if (index === lastIndex) {
    heap.items.pop();
    return;
  }
  const last = heap.items.pop()!;
  heap.items[index] = last;
  heap.at.set(pairKey(last.a, last.b), index);
  siftUp(heap, index);
  siftDown(heap, index);
}

function removeColumn(heap: WorkingHeap, columnId: string) {
  const keys = heap.items.filter((item) => item.b === columnId).map((item) => pairKey(item.a, item.b));
  for (const key of keys) {
    const index = heap.at.get(key);
    if (index !== undefined) heapRemoveAt(heap, index);
  }
}

function heapSetSim(heap: WorkingHeap, a: string, b: string, sim: number) {
  const index = heap.at.get(pairKey(a, b));
  if (index === undefined) return;
  heap.items[index] = { ...heap.items[index], sim };
  siftUp(heap, index);
  siftDown(heap, index);
}

function editHeap(items: PairRef[], at: Map<string, number>): WorkingHeap {
  return { items: items.map((item) => ({ ...item })), at: new Map(at) };
}

export function selectPair(world: World, docA: Sentence[], docB: Sentence[]): Decision | null {
  let best: { a: Sentence; b: Sentence; sim: number } | null = null;
  for (const a of docA) {
    for (const b of docB) {
      const sim = sentenceSimilarity(world, a.id, b.id);
      const pair = { a, b, sim };
      if (!best || better({ a: a.id, b: b.id, sim }, { a: best.a.id, b: best.b.id, sim: best.sim })) best = pair;
    }
  }
  return best ? decidePair(best.b, best.a, best.sim, world.params) : null;
}

function makeSentence(id: string, kind: SentenceKind): Sentence {
  return { id, kind, text: id, carries: [id] };
}

function articleLetter(index: number): string {
  let n = index + 1;
  let name = "";
  while (n > 0) {
    n -= 1;
    name = String.fromCharCode(65 + (n % 26)) + name;
    n = Math.floor(n / 26);
  }
  return name;
}

function relabel(sentences: Sentence[], letter: string) {
  sentences.forEach((sentence, index) => {
    const id = `${letter}S${index + 1}`;
    sentence.id = id;
    sentence.text = id;
    sentence.carries = [id];
  });
}

export function generate(input: Params): World {
  const params = sanitize(input);
  const rng = mulberry32(params.seed);
  const proper = Array.from({ length: params.facts }, (_, index) => makeSentence(`S${index + 1}`, "fact"));
  const sentences = [...proper];
  const matrix: number[][] = sentences.map((_, row) => sentences.map((_, col) => (row === col ? 1 : 0)));
  for (let row = 0; row < sentences.length; row += 1) {
    for (let col = row + 1; col < sentences.length; col += 1) {
      const value = params.onMin + rng() * (params.onMax - params.onMin);
      matrix[row][col] = value;
      matrix[col][row] = value;
    }
  }
  const a: Sentence[] = [];
  const properPool = [...proper];
  while (a.length < params.sentencesA) {
    const next = take(rng, properPool);
    if (!next) break;
    a.push(next);
  }
  const b = [...properPool];
  relabel(a, "A");
  const groups: Sentence[][] = Array.from({ length: Math.max(1, params.articles - 1) }, () => []);
  b.forEach((sentence, index) => groups[index % groups.length].push(sentence));
  const others = groups
    .map((group, index) => ({ letter: articleLetter(index + 1), sentences: group }))
    .filter((article) => article.sentences.length > 0);
  for (const article of others) relabel(article.sentences, article.letter);
  const articles = [
    { id: "A", sentences: a.map(cloneSentence) },
    ...others.map((article) => ({ id: article.letter, sentences: article.sentences.map(cloneSentence) })),
  ];
  return {
    params,
    sentences,
    matrix,
    initialA: a.map(cloneSentence),
    initialB: b.map(cloneSentence),
    articles,
  };
}

function buildHeap(a: Sentence[], b: Sentence[], world: World, matrix: number[][] = world.matrix): WorkingHeap {
  const heap: WorkingHeap = { items: [], at: new Map() };
  for (const left of a) {
    for (const right of b) heapPush(heap, { a: left.id, b: right.id, sim: sentenceSimilarity(world, left.id, right.id, matrix) });
  }
  return heap;
}

export function startFrom(world: World, a: Sentence[], b: Sentence[]): LoopState {
  const heap = buildHeap(a, b, world, world.matrix);
  return {
    world,
    a: a.map(cloneSentence),
    aBeforeCleanup: null,
    b: b.map(cloneSentence),
    iteration: 0,
    comparisons: a.length * b.length,
    done: false,
    log: [],
    heap: heap.items,
    heapAt: heap.at,
    matrix: cloneMatrix(world.matrix),
    stopReason: null,
  };
}

export function start(world: World): LoopState {
  return startFrom(world, world.initialA, world.initialB);
}

function postprocess(doc: Sentence[]): Sentence[] {
  return doc.filter((sentence, index) => {
    const redundant = doc.some((other, otherIndex) => {
      if (index === otherIndex) return false;
      if (!subset(sentence.carries, other.carries)) return false;
      if (!subset(other.carries, sentence.carries)) return true;
      return otherIndex < index;
    });
    return !redundant;
  });
}

function finish(state: LoopState, stopReason: NonNullable<LoopState["stopReason"]>): LoopState {
  return { ...state, aBeforeCleanup: state.a, a: postprocess(state.a), done: true, stopReason };
}

function reevaluateRow(state: LoopState, matrix: number[][], rowId: string, columns: Sentence[]) {
  const index = indexOf(state.world.sentences);
  const row = index.get(rowId);
  if (row === undefined) return;
  const rng = mulberry32((state.world.params.seed >>> 0) + (state.iteration + 1) * 0x9e3779b1);
  for (const column of columns) {
    const col = index.get(column.id);
    if (col === undefined || col === row) continue;
    const value = state.world.params.onMin + rng() * (state.world.params.onMax - state.world.params.onMin);
    matrix[row][col] = value;
    matrix[col][row] = value;
  }
}

export function step(state: LoopState): LoopState {
  if (state.done) return state;
  if (state.b.length === 0) return finish(state, "empty-b");
  if (state.a.length === 0) return finish(state, "empty-a");

  const best = state.heap[0];
  if (!best) return finish(state, "empty-b");

  const targetSentence = state.a.find((sentence) => sentence.id === best.a)!;
  const sourceSentence = state.b.find((sentence) => sentence.id === best.b)!;
  const selected = decidePair(sourceSentence, targetSentence, best.sim, state.world.params);
  const a = state.a.map(cloneSentence);
  const matrix = cloneMatrix(state.matrix);
  const applied: Applied[] = [];
  let comparisons = state.comparisons;
  if (selected.label === "new") {
    a.push(cloneSentence(sourceSentence));
    applied.push({ label: "new", sentence: sourceSentence.id, carries: [...sourceSentence.carries], target: null });
  } else if (selected.label === "fusion") {
    const target = a.find((sentence) => sentence.id === selected.target)!;
    target.carries = union(target.carries, sourceSentence.carries);
    target.text = `${target.text} + ${sourceSentence.text}`;
    applied.push({ label: "fusion", sentence: sourceSentence.id, carries: [...sourceSentence.carries], target: target.id });
  } else if (selected.label === "duplicate") {
    const target = a.find((sentence) => sentence.id === selected.target)!;
    target.carries = union(target.carries, sourceSentence.carries);
  }
  const b = selected.label === "reject" ? state.b : state.b.filter((sentence) => sentence.id !== sourceSentence.id);
  let heap = state.heap;
  let heapAt = state.heapAt;
  if (selected.label !== "reject") {
    const edited = editHeap(state.heap, state.heapAt);
    removeColumn(edited, sourceSentence.id);
    if (selected.label === "fusion" && selected.target) {
      reevaluateRow(state, matrix, selected.target, b);
      for (const column of b) {
        heapSetSim(edited, selected.target, column.id, sentenceSimilarity(state.world, selected.target, column.id, matrix));
      }
      comparisons += b.length;
    }
    if (selected.label === "new") {
      for (const column of b) {
        heapPush(edited, {
          a: sourceSentence.id,
          b: column.id,
          sim: sentenceSimilarity(state.world, sourceSentence.id, column.id, matrix),
        });
      }
      comparisons += b.length;
    }
    heap = edited.items;
    heapAt = edited.at;
  }
  const next: LoopState = {
    ...state,
    a,
    b,
    matrix,
    heap,
    heapAt,
    comparisons,
    iteration: state.iteration + 1,
    log: [...state.log, { selected, removed: selected.label === "duplicate" ? [sourceSentence.id] : [], applied }],
  };
  if (selected.label === "reject") return finish(next, "reject");
  return next.b.length === 0 ? finish(next, "empty-b") : next;
}

export function run(state: LoopState): LoopState {
  let current = state;
  let guard = 0;
  while (!current.done && guard < 1000) {
    current = step(current);
    guard += 1;
  }
  return current;
}

export function dropDuplicates(state: LoopState): LoopState {
  if (state.done || state.a.length === 0 || state.b.length === 0) return state;
  const doomed = state.b.filter((column) =>
    state.a.some((row) => decisionFromSimilarity(sentenceSimilarity(state.world, row.id, column.id, state.matrix), decisionThresholds(state.world.params)) === "duplicate"));
  if (doomed.length === 0) return state;
  const removed = new Set(doomed.map((sentence) => sentence.id));
  const a = state.a.map(cloneSentence);
  const log = [...state.log];
  for (const column of doomed) {
    let target = a[0];
    let sim = sentenceSimilarity(state.world, target.id, column.id, state.matrix);
    for (const row of a) {
      const value = sentenceSimilarity(state.world, row.id, column.id, state.matrix);
      if (value > sim || (value === sim && row.id < target.id)) {
        target = row;
        sim = value;
      }
    }
    target.carries = union(target.carries, column.carries);
    log.push({ selected: decidePair(column, target, sim, state.world.params), removed: [column.id], applied: [] });
  }
  const b = state.b.filter((sentence) => !removed.has(sentence.id));
  const edited = editHeap(state.heap, state.heapAt);
  for (const column of doomed) removeColumn(edited, column.id);
  const next: LoopState = {
    ...state,
    a,
    b,
    log,
    iteration: state.iteration + doomed.length,
    heap: edited.items,
    heapAt: edited.at,
  };
  return b.length === 0 ? finish(next, "empty-b") : next;
}

export type GridBeat = {
  key: string;
  title: string;
  why: string;
  rows: Sentence[];
  columns: Sentence[];
  matrix: number[][];
  labels: boolean;
  chosen: { row: string; column: string } | null;
  axisOnly: boolean;
  heap: PairRef[];
};

function gridBeat(state: LoopState, beat: Omit<GridBeat, "rows" | "columns" | "matrix" | "heap">): GridBeat {
  return {
    ...beat,
    rows: beat.axisOnly ? state.a : state.aBeforeCleanup ?? state.a,
    columns: beat.axisOnly ? [] : state.b,
    matrix: state.matrix,
    heap: activeHeap(state),
  };
}

export function gridBeats(world: World): GridBeat[] {
  const articles = articlesOf(world);
  const incoming = articles.slice(1).flatMap((article) => article.sentences);
  let state = startFrom(world, articles[0]?.sentences ?? world.initialA, incoming);
  const beats = [
    gridBeat(state, {
      key: "weights",
      title: "Wagi",
      why: "Wiersze to zdania źródła. Kolumny to zdania z reszty. W komórce jest podobieństwo.",
      labels: false,
      chosen: null,
      axisOnly: false,
    }),
    gridBeat(state, {
      key: "labels",
      title: "Etykiety",
      why: "Każda komórka dostaje D, F, A albo R. Liczby zostają te same.",
      labels: true,
      chosen: null,
      axisOnly: false,
    }),
  ];
  const beforeDrop = state.log.length;
  state = dropDuplicates(state);
  const removed = state.log.slice(beforeDrop).map((turn) => `${turn.selected.sentence.id} (${turn.selected.target})`);
  beats.push(gridBeat(state, {
    key: "duplicates",
    title: "Duplikaty",
    why: removed.length > 0
      ? `Kolumny ${removed.join(", ")} znikają. Jedno D w kolumnie wystarcza, bo to jedno zdanie. Wiersz źródła zostaje bez dopisku.`
      : "Żadna kolumna nie jest duplikatem. Tabela zostaje.",
    labels: true,
    chosen: null,
    axisOnly: false,
  }));
  let guard = 0;
  while (!state.done && guard < 1000) {
    const next = step(state);
    const selected = next.log[next.log.length - 1]?.selected ?? null;
    const why = !selected
      ? "Brak pary."
      : selected.label === "fusion"
        ? `F dokleja ${selected.sentence.id} do wiersza ${selected.target} i losuje ten wiersz od nowa wobec kolumn, które zostały.`
        : selected.label === "new"
          ? `A dopisuje ${selected.sentence.id} jako nowy wiersz. Liczby wobec pozostałych kolumn już były w macierzy.`
          : selected.label === "duplicate"
            ? `D usuwa kolumnę ${selected.sentence.id} (${selected.target}). Wiersz źródła zostaje bez dopisku.`
            : "R urywa pętlę. Dalsze kolumny nie wchodzą do źródła.";
    beats.push(gridBeat(next, {
      key: `op-${next.iteration}`,
      title: !selected
        ? "Krok"
        : selected.label === "new"
          ? `Add ${selected.sentence.id}`
          : selected.label === "fusion"
            ? `Fuzja ${selected.sentence.id}`
            : selected.label === "duplicate"
              ? `Duplikat ${selected.sentence.id}`
              : "Reject",
      why,
      labels: true,
      chosen: selected?.target ? { row: selected.target, column: selected.sentence.id } : null,
      axisOnly: false,
    }));
    state = next;
    guard += 1;
  }
  beats.push(gridBeat(state, {
    key: "axis",
    title: "Oś Y",
    why: "Zostają zdania źródła. To jest cała oś Y po add, fuzjach i sprzątaniu na końcu.",
    labels: false,
    chosen: null,
    axisOnly: true,
  }));
  return beats;
}

export function assess(state: LoopState, stage: "beforeCleanup" | "afterCleanup" = "afterCleanup"): Assessment {
  const a = stage === "beforeCleanup" ? state.aBeforeCleanup ?? state.a : state.a;
  const initial = [...state.world.initialA, ...state.world.initialB];
  const target = [...new Set(initial.flatMap((sentence) => sentence.carries))].sort();
  const covered = [...new Set(a.flatMap((sentence) => sentence.carries))].sort();
  const coveredSet = new Set(covered);
  const missing = target.filter((id) => !coveredSet.has(id));
  const redundant = a
    .filter((sentence) => a.some((other) => other.id !== sentence.id && subset(sentence.carries, other.carries)))
    .map((sentence) => sentence.id);
  const leftover = state.b.map((sentence) => sentence.id);
  return {
    target,
    covered,
    missing,
    infectIn: [],
    redundant,
    leftover,
    success: state.done && (state.stopReason === "empty-b" || state.stopReason === "reject") &&
      missing.length === 0 && redundant.length === 0,
    iterations: state.log.length,
    comparisons: state.comparisons,
  };
}

export type MarkName = "zostało" | "doszło" | "scalone" | "duplikat" | "odrzucone";

export type MarkedSentence = { id: string; text: string; mark: MarkName; note: string };

export type ArticleCell = {
  article: string;
  decisions: Label[];
  stop: "empty-b" | "reject" | "empty-a" | "kept";
};

export type RawResult = {
  source: Sentence[];
  sourceBeforeCleanup: Sentence[];
  cells: ArticleCell[];
  log: Iteration[];
  comparisons: number;
  iterations: number;
  incoming: Sentence[];
};

export type Score = { reward: number; penalty: number; value: number; success: boolean };

export type Evaluation = RawResult & { marks: MarkedSentence[]; score: Score };

export type ArticleFilm = { article: string; frames: LoopState[] };

export type Algorithm = {
  id: string;
  label: string;
  run(world: World): RawResult;
};

function articlesOf(world: World): Article[] {
  if (world.articles && world.articles.length > 0) return world.articles;
  const others = world.initialB.length > 0 ? [{ id: "Artykuł 2", sentences: world.initialB }] : [];
  return [{ id: "Źródło", sentences: world.initialA }, ...others];
}

function placedSentences(world: World): Sentence[] {
  return articlesOf(world).flatMap((article) => article.sentences);
}

export function activeHeap(state: LoopState): PairRef[] {
  const aIds = new Set(state.a.map((sentence) => sentence.id));
  const bIds = new Set(state.b.map((sentence) => sentence.id));
  return state.heap
    .filter((item) => aIds.has(item.a) && bIds.has(item.b))
    .sort((left, right) => (better(left, right) ? -1 : better(right, left) ? 1 : 0));
}

function runInner(world: World, a: Sentence[], b: Sentence[], article: string, films: ArticleFilm[] | null): LoopState {
  const frames = [startFrom(world, a, b)];
  let state = frames[0];
  let guard = 0;
  while (!state.done && guard < 1000) {
    state = step(state);
    frames.push(state);
    guard += 1;
  }
  if (films) films.push({ article, frames });
  return state;
}

function align(world: World, films: ArticleFilm[] | null): RawResult {
  const articles = articlesOf(world);
  const source = articles[0];
  const others = articles.slice(1).filter((article) => article.sentences.length > 0);
  const incoming = others.flatMap((article) => article.sentences);
  const owner = new Map(others.flatMap((article) => article.sentences.map((sentence) => [sentence.id, article.id])));
  const finished = runInner(world, source.sentences, incoming, "B", films);
  const current = (finished.aBeforeCleanup ?? finished.a).map(cloneSentence);
  const cells = others.map((article) => {
    const decisions = finished.log
      .filter((turn) => owner.get(turn.selected.sentence.id) === article.id)
      .map((turn) => turn.selected.label);
    const remaining = finished.b.some((sentence) => owner.get(sentence.id) === article.id);
    return { article: article.id, decisions, stop: remaining ? finished.stopReason ?? "reject" : "empty-b" as const };
  });
  return {
    source: postprocess(current),
    sourceBeforeCleanup: current,
    cells,
    log: finished.log,
    comparisons: finished.comparisons,
    iterations: finished.log.length,
    incoming,
  };
}

function keepSource(world: World): RawResult {
  const articles = articlesOf(world);
  const source = articles[0].sentences.map(cloneSentence);
  const others = articles.slice(1).filter((article) => article.sentences.length > 0);
  return {
    source,
    sourceBeforeCleanup: source.map(cloneSentence),
    cells: others.map((article) => ({ article: article.id, decisions: [], stop: "kept" as const })),
    log: [],
    comparisons: 0,
    iterations: 0,
    incoming: others.flatMap((article) => article.sentences),
  };
}

export function markedSequence(result: Pick<RawResult, "source" | "log" | "incoming">): MarkedSentence[] {
  const fused = new Map<string, string[]>();
  const duplicates: { id: string; target: string }[] = [];
  const added = new Set<string>();
  const absorbed = new Set<string>();
  for (const turn of result.log) {
    const selected = turn.selected;
    if (selected.label === "new") added.add(selected.sentence.id);
    if (selected.label === "fusion" && selected.target) {
      const list = fused.get(selected.target) ?? [];
      list.push(selected.sentence.id);
      fused.set(selected.target, list);
      absorbed.add(selected.sentence.id);
    }
    if (selected.label === "duplicate" && selected.target) {
      duplicates.push({ id: selected.sentence.id, target: selected.target });
      absorbed.add(selected.sentence.id);
    }
  }
  const lines: MarkedSentence[] = result.source.map((sentence) => {
    const notes: string[] = [];
    let mark: MarkName = added.has(sentence.id) ? "doszło" : "zostało";
    if (fused.has(sentence.id)) {
      mark = "scalone";
      notes.push(`wchłonięte: ${fused.get(sentence.id)!.join(", ")}`);
    }
    return { id: sentence.id, text: sentence.text, mark, note: notes.join(". ") };
  });
  for (const duplicate of duplicates) {
    lines.push({ id: duplicate.id, text: `${duplicate.id} (${duplicate.target})`, mark: "duplikat", note: "" });
  }
  const present = new Set(result.source.map((sentence) => sentence.id));
  for (const sentence of result.incoming) {
    if (present.has(sentence.id) || absorbed.has(sentence.id)) continue;
    lines.push({ id: sentence.id, text: sentence.text, mark: "odrzucone", note: "zostało poza źródłem" });
  }
  return lines;
}

export function scoreOf(world: World, source: Sentence[]): Score {
  const placed = placedSentences(world);
  const target = [...new Set(placed.flatMap((sentence) => sentence.carries))].sort();
  const covered = new Set(source.flatMap((sentence) => sentence.carries));
  const redundant = source.filter((sentence) => source.some((other) => other.id !== sentence.id && subset(sentence.carries, other.carries)));
  const reward = target.length === 0 ? 1 : target.filter((id) => covered.has(id)).length / target.length;
  return {
    reward,
    penalty: 0,
    value: reward,
    success: target.every((id) => covered.has(id)) && redundant.length === 0,
  };
}

export function evaluate(world: World, algorithm: Algorithm): Evaluation {
  const result = algorithm.run(world);
  return { ...result, marks: markedSequence(result), score: scoreOf(world, result.source) };
}

export const ALGORITHMS: Algorithm[] = [
  { id: "dfar", label: "D / F / A / R", run: (world) => align(world, null) },
  { id: "keep-source", label: "Zostaw źródło", run: keepSource },
];

export function algorithmById(id: string): Algorithm {
  return ALGORITHMS.find((algorithm) => algorithm.id === id) ?? ALGORITHMS[0];
}

export function trace(world: World, algorithm: Algorithm = ALGORITHMS[0]): { evaluation: Evaluation; films: ArticleFilm[] } {
  if (algorithm.id !== "dfar") return { evaluation: evaluate(world, algorithm), films: [] };
  const films: ArticleFilm[] = [];
  const result = align(world, films);
  return { evaluation: { ...result, marks: markedSequence(result), score: scoreOf(world, result.source) }, films };
}

function prototypeWorld(articles: Article[], sims: Record<string, number>): World {
  const sentences = articles.flatMap((article) => article.sentences);
  const index = new Map(sentences.map((sentence, position) => [sentence.id, position]));
  const matrix = sentences.map(() => sentences.map(() => 0));
  for (let position = 0; position < sentences.length; position += 1) matrix[position][position] = 1;
  for (const [key, value] of Object.entries(sims)) {
    const [left, right] = key.split("|");
    const row = index.get(left);
    const col = index.get(right);
    if (row === undefined || col === undefined) continue;
    matrix[row][col] = value;
    matrix[col][row] = value;
  }
  return {
    params: { ...DEFAULTS, seed: 0, articles: articles.length },
    sentences,
    matrix,
    initialA: articles[0].sentences,
    initialB: articles.slice(1).flatMap((article) => article.sentences),
    articles,
  };
}

export function prototypeOffTopic(): World {
  return prototypeWorld(
    [
      { id: "A", sentences: [makeSentence("AS1", "fact"), makeSentence("AS2", "fact")] },
      { id: "B", sentences: [makeSentence("BS1", "fact"), makeSentence("BS2", "fact")] },
    ],
    { "AS1|BS1": -0.95, "AS1|BS2": -0.95, "AS2|BS1": -0.95, "AS2|BS2": -0.95 },
  );
}

export function prototypeOneFact(): World {
  return prototypeWorld(
    [
      { id: "A", sentences: [makeSentence("AS1", "fact")] },
      { id: "B", sentences: [makeSentence("BS1", "fact"), makeSentence("BS2", "fact")] },
    ],
    { "AS1|BS1": -0.25, "AS1|BS2": -0.95, "BS1|BS2": -0.95 },
  );
}

export const PROTOTYPES: { id: string; label: string; build: () => World }[] = [
  { id: "off-topic", label: "B nie na temat, zostaje źródło", build: prototypeOffTopic },
  { id: "one-fact", label: "Z B wchodzi tylko BS1", build: prototypeOneFact },
];

function redundantCount(source: Sentence[]): number {
  return source.filter((sentence) => source.some((other) => other.id !== sentence.id && subset(sentence.carries, other.carries))).length;
}

export async function benchmark(
  params: Params,
  onProgress?: (completed: number) => void,
  algorithm: Algorithm = ALGORITHMS[0],
): Promise<BenchmarkRow> {
  const snapshot = { ...params };
  const total = {
    comparisons: 0, iterations: 0, successes: 0,
    successesBeforeCleanup: 0, redundantBeforeCleanup: 0, redundantAfterCleanup: 0,
    reward: 0, penalty: 0, score: 0,
  };
  const runs = 100;
  for (let seed = 1; seed <= runs; seed += 1) {
    const world = generate({ ...snapshot, seed });
    const result = evaluate(world, algorithm);
    const before = scoreOf(world, result.sourceBeforeCleanup);
    total.comparisons += result.comparisons;
    total.iterations += result.iterations;
    total.successes += Number(result.score.success);
    total.successesBeforeCleanup += Number(before.success);
    total.redundantBeforeCleanup += redundantCount(result.sourceBeforeCleanup);
    total.redundantAfterCleanup += redundantCount(result.source);
    total.reward += result.score.reward;
    total.penalty += result.score.penalty;
    total.score += result.score.value;
    onProgress?.(seed);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return {
    runs,
    meanComparisons: total.comparisons / runs,
    meanIterations: total.iterations / runs,
    successPercent: (total.successes / runs) * 100,
    successBeforeCleanupPercent: (total.successesBeforeCleanup / runs) * 100,
    meanRedundantBeforeCleanup: total.redundantBeforeCleanup / runs,
    meanRedundantAfterCleanup: total.redundantAfterCleanup / runs,
    meanReward: total.reward / runs,
    meanPenalty: total.penalty / runs,
    meanScore: total.score / runs,
  };
}
