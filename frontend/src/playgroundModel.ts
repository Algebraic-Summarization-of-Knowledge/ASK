export type DocSetup = {
  id: string;
  facts: number;
  simFrom: number;
  simTo: number;
  inject: number;
};

export type PlaySettings = {
  docs: DocSetup[];
  noiseFacts: number;
  noiseFrom: number;
  noiseTo: number;
  noiseInject: number;
  window: number;
  randomN: boolean;
  factsPerSentence: number;
  scoreMode: ScoreMode;
  duplicateFrom: number;
  duplicateTo: number;
  fusionFrom: number;
  fusionTo: number;
  addFrom: number;
  addTo: number;
  rejectFrom: number;
  rejectTo: number;
};

export type Fact = { id: string; article: string; index: number };

export type BuiltSentence = {
  id: string;
  article: string;
  facts: Fact[];
  text: string;
};

export type PlayWorld = {
  settings: PlaySettings;
  sourceFacts: Fact[];
  otherFacts: Fact[];
  factMatrix: number[][];
  rowSentences: BuiltSentence[];
  columnSentences: BuiltSentence[];
  sentenceMatrix: number[][];
  scoreMode: ScoreMode;
  factSimilarities: Map<string, number>;
};

export type ScoreMode = "pairs" | "best" | "match";

export const SCORE_MODES: { id: ScoreMode; label: string; lead: string }[] = [
  {
    id: "pairs",
    label: "Wszystkie pary",
    lead: "Średnia każdej pary faktów. Średnia po wszystkich permutacjach dopasowań daje ten sam wynik, bo każda para wypada równie często.",
  },
  {
    id: "best",
    label: "Best-match",
    lead: "Każdy fakt przychodzący bierze swoje maksimum. Ten sam fakt źródła może wygrać wiele razy i wciągnąć zdanie w próg D.",
  },
  {
    id: "match",
    label: "Skojarzenie",
    lead: "Najlepsza permutacja: każdy fakt co najwyżej raz. Suma wag jest dzielona przez dłuższe zdanie, więc fakt bez pary liczy się jako 0.",
  },
];

export type PlayLabel = "D" | "F" | "A" | "R";

type Range = { from: number; to: number };

export const PLAY_DEFAULTS: PlaySettings = {
  docs: [
    { id: "A", facts: 20, simFrom: 1, simTo: 0, inject: 0 },
    { id: "B", facts: 20, simFrom: 1, simTo: 0, inject: 0 },
  ],
  noiseFacts: 5,
  noiseFrom: 0,
  noiseTo: -1,
  noiseInject: 0,
  window: 10,
  randomN: true,
  factsPerSentence: 3,
  scoreMode: "pairs",
  duplicateFrom: 0.9,
  duplicateTo: 1,
  fusionFrom: 0.5,
  fusionTo: 0.9,
  addFrom: 0.1,
  addTo: 0.5,
  rejectFrom: -1,
  rejectTo: 0.1,
};

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function rangeOf(from: number, to: number): Range {
  const low = clamp(Number.isFinite(from) ? from : 0, -1, 1);
  const high = clamp(Number.isFinite(to) ? to : 0, -1, 1);
  return low <= high ? { from: low, to: high } : { from: high, to: low };
}

function covers(sim: number, range: Range): boolean {
  return sim >= range.from && sim <= range.to;
}

export function sanitizeSettings(input: PlaySettings): PlaySettings {
  const docs = (input.docs.length > 0 ? input.docs : PLAY_DEFAULTS.docs).map((doc) => ({
    id: doc.id,
    facts: Math.max(1, Math.round(doc.facts) || 1),
    simFrom: clamp(doc.simFrom, -1, 1),
    simTo: clamp(doc.simTo, -1, 1),
    inject: clamp(doc.inject ?? 0, 0, 1),
  }));
  const window = Math.max(3, Math.round(input.window) || 3);
  const duplicate = rangeOf(input.duplicateFrom, input.duplicateTo);
  const fusion = rangeOf(input.fusionFrom, input.fusionTo);
  const add = rangeOf(input.addFrom, input.addTo);
  const reject = rangeOf(input.rejectFrom, input.rejectTo);
  return {
    docs,
    noiseFacts: Math.max(1, Math.round(input.noiseFacts) || 1),
    noiseFrom: clamp(input.noiseFrom, -1, 1),
    noiseTo: clamp(input.noiseTo, -1, 1),
    noiseInject: clamp(input.noiseInject ?? 0, 0, 1),
    window,
    randomN: input.randomN,
    factsPerSentence: Math.min(window - 1, Math.max(2, Math.round(input.factsPerSentence) || 2)),
    scoreMode: input.scoreMode === "best" || input.scoreMode === "match" ? input.scoreMode : "pairs",
    duplicateFrom: duplicate.from,
    duplicateTo: duplicate.to,
    fusionFrom: fusion.from,
    fusionTo: fusion.to,
    addFrom: add.from,
    addTo: add.to,
    rejectFrom: reject.from,
    rejectTo: reject.to,
  };
}

export function nextArticleId(ids: string[]): string | null {
  const used = new Set(ids);
  for (let code = 66; code <= 90; code += 1) {
    const letter = String.fromCharCode(code);
    if (letter === "X" || used.has(letter)) continue;
    return letter;
  }
  return null;
}

export function windowsOf<T>(items: T[], size: number): T[][] {
  if (items.length === 0) return [];
  const width = Math.max(1, Math.round(size));
  if (items.length <= width) return [items.slice()];
  const windows: T[][] = [];
  for (let start = 0; start + width <= items.length; start += 1) {
    windows.push(items.slice(start, start + width));
  }
  return windows;
}

export function drawCount(windowLength: number, windowSize: number, random: boolean, fixed: number, rng: () => number): number {
  const upper = Math.max(1, Math.min(windowLength, Math.max(1, windowSize - 1)));
  const lower = Math.min(2, upper);
  if (!random) return Math.min(upper, Math.max(lower, Math.round(fixed) || lower));
  return lower + Math.floor(rng() * (upper - lower + 1));
}

function uniform(rng: () => number, from: number, to: number): number {
  const low = Math.min(from, to);
  const high = Math.max(from, to);
  return low + rng() * (high - low);
}

function makeFacts(article: string, count: number): Fact[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${article}F${index + 1}`,
    article,
    index,
  }));
}

function sampleFacts(facts: Fact[], count: number, rng: () => number): Fact[] {
  const copy = facts.slice();
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    const item = copy[index];
    copy[index] = copy[swap];
    copy[swap] = item;
  }
  return copy.slice(0, count).sort((left, right) => left.index - right.index);
}

function decay(from: number, to: number, distance: number, span: number): number {
  if (span <= 0 || distance <= 0) return from;
  return from + (to - from) * (distance / span);
}

export type FactLink = { incoming: string; source: string; sim: number };

/** Minimum-cost perfect matching for a square matrix. Cost is `-v[0]` from the Kuhn–Munkres method. */
function hungarian(cost: number[][]): { total: number; columnOfRow: number[] } {
  const n = cost.length;
  const u = Array(n + 1).fill(0);
  const v = Array(n + 1).fill(0);
  const p = Array(n + 1).fill(0);
  const way = Array(n + 1).fill(0);
  for (let i = 1; i <= n; i += 1) {
    p[0] = i;
    let j0 = 0;
    const minv = Array(n + 1).fill(Infinity);
    const used = Array(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= n; j += 1) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= n; j += 1) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }
  const columnOfRow = Array(n).fill(0);
  for (let j = 1; j <= n; j += 1) columnOfRow[p[j] - 1] = j - 1;
  return { total: -v[0], columnOfRow };
}

function matchedFacts(
  rowFacts: string[],
  columnFacts: string[],
  similarity: (rowId: string, columnId: string) => number,
): { sum: number; links: FactLink[] } {
  const height = rowFacts.length;
  const width = columnFacts.length;
  const n = Math.max(height, width);
  const weights = Array.from({ length: n }, (_, row) => Array.from({ length: n }, (_, column) => (
    row >= height || column >= width ? 0 : similarity(rowFacts[row], columnFacts[column])
  )));
  const { columnOfRow } = hungarian(weights.map((row) => row.map((value) => -value)));
  const links: FactLink[] = [];
  let sum = 0;
  for (let row = 0; row < n; row += 1) {
    const column = columnOfRow[row];
    sum += weights[row][column];
    if (row < height && column < width) {
      links.push({ source: rowFacts[row], incoming: columnFacts[column], sim: weights[row][column] });
    }
  }
  return { sum, links };
}

export function scoreFacts(
  rowFacts: string[],
  columnFacts: string[],
  similarity: (rowId: string, columnId: string) => number,
  mode: ScoreMode,
): number {
  if (rowFacts.length === 0 || columnFacts.length === 0) return 0;
  if (mode === "match") {
    return matchedFacts(rowFacts, columnFacts, similarity).sum / Math.max(rowFacts.length, columnFacts.length);
  }
  if (mode === "best") {
    let sum = 0;
    for (const column of columnFacts) {
      let best = -Infinity;
      for (const row of rowFacts) best = Math.max(best, similarity(row, column));
      sum += best;
    }
    return sum / columnFacts.length;
  }
  let sum = 0;
  let count = 0;
  for (const column of columnFacts) {
    for (const row of rowFacts) {
      sum += similarity(row, column);
      count += 1;
    }
  }
  return sum / count;
}

export function labelSimilarity(sim: number, settings: PlaySettings): PlayLabel {
  const duplicate = rangeOf(settings.duplicateFrom, settings.duplicateTo);
  const fusion = rangeOf(settings.fusionFrom, settings.fusionTo);
  const add = rangeOf(settings.addFrom, settings.addTo);
  const reject = rangeOf(settings.rejectFrom, settings.rejectTo);
  if (covers(sim, duplicate)) return "D";
  if (covers(sim, fusion)) return "F";
  if (covers(sim, add)) return "A";
  if (covers(sim, reject)) return "R";
  return "R";
}

function sentencesFrom(article: string, facts: Fact[], settings: PlaySettings, rng: () => number): BuiltSentence[] {
  return windowsOf(facts, settings.window).map((window, index) => {
    const count = drawCount(window.length, settings.window, settings.randomN, settings.factsPerSentence, rng);
    const picked = sampleFacts(window, count, rng);
    return {
      id: `${article}S${index + 1}`,
      article,
      facts: picked,
      text: picked.map((fact) => fact.id).join(" + "),
    };
  });
}

function injectionTargets(id: string, onTopic: string[]): string[] {
  if (id === "X") return onTopic;
  if (id === "A") return onTopic.filter((article) => article !== "A");
  return ["A", ...onTopic.filter((article) => article !== "A" && article !== id)];
}

function insertFact(sequence: Fact[], fact: Fact, rng: () => number) {
  const at = Math.floor(rng() * (sequence.length + 1));
  sequence.splice(at, 0, fact);
}

export type DirectedInject = { aToB: number; bToA: number };

function copyFacts(
  fromId: string,
  toId: string,
  count: number,
  groups: { id: string; facts: Fact[] }[],
  sequences: Map<string, Fact[]>,
  rng: () => number,
) {
  const from = groups.find((group) => group.id === fromId);
  const target = sequences.get(toId);
  const howMany = Math.max(0, Math.round(count));
  if (!from || !target || howMany === 0) return;
  for (const fact of sampleFacts(from.facts, Math.min(howMany, from.facts.length), rng)) {
    insertFact(target, fact, rng);
  }
}

export function generatePlay(
  input: PlaySettings,
  rng: () => number = Math.random,
  options?: { directed?: DirectedInject | null },
): PlayWorld {
  const settings = sanitizeSettings(input);
  const groups = [
    ...settings.docs.map((doc) => ({ ...doc, facts: makeFacts(doc.id, doc.facts) })),
    {
      id: "X",
      simFrom: settings.noiseFrom,
      simTo: settings.noiseTo,
      inject: settings.noiseInject,
      facts: makeFacts("X", settings.noiseFacts),
    },
  ];
  const source = groups[0];
  const others = groups.slice(1);
  const byId = new Map(groups.flatMap((group) => group.facts.map((fact) => [fact.id, fact])));
  const rangeOfArticle = new Map(groups.map((group) => [group.id, { from: group.simFrom, to: group.simTo }]));

  function pair(leftId: string, rightId: string, crossed: Map<string, number>): number {
    if (leftId === rightId) return 1;
    const left = byId.get(leftId);
    const right = byId.get(rightId);
    if (!left || !right) return 0;
    if (left.article === right.article) {
      const range = rangeOfArticle.get(left.article)!;
      const span = Math.max(1, groups.find((group) => group.id === left.article)!.facts.length - 1);
      return decay(range.from, range.to, Math.abs(left.index - right.index), span);
    }
    const key = [leftId, rightId].sort().join("|");
    const stored = crossed.get(key);
    if (stored !== undefined) return stored;
    const article = left.article === "X" || right.article === "X"
      ? "X"
      : left.article === source.id ? right.article : left.article;
    const range = rangeOfArticle.get(article)!;
    const value = uniform(rng, range.from, range.to);
    crossed.set(key, value);
    return value;
  }

  const crossed = new Map<string, number>();
  const otherFacts = others.flatMap((group) => group.facts);
  const factMatrix = source.facts.map((row) => otherFacts.map((column) => pair(row.id, column.id, crossed)));
  const onTopic = settings.docs.map((doc) => doc.id);
  const sequences = new Map(groups.map((group) => [group.id, group.facts.slice()]));
  const directed = options?.directed;
  if (directed) {
    copyFacts("A", "B", directed.aToB, groups, sequences, rng);
    copyFacts("B", "A", directed.bToA, groups, sequences, rng);
  } else {
    for (const group of groups) {
      if (group.inject <= 0) continue;
      for (const fact of group.facts) {
        for (const target of injectionTargets(group.id, onTopic)) {
          if (rng() < group.inject) insertFact(sequences.get(target)!, fact, rng);
        }
      }
    }
  }
  const built = groups.map((group) => sentencesFrom(group.id, sequences.get(group.id)!, settings, rng));
  const rowSentences = built[0];
  const columnSentences = built.slice(1).flat();
  const sentenceMatrix = rowSentences.map((row) => columnSentences.map((column) => scoreFacts(
    row.facts.map((fact) => fact.id),
    column.facts.map((fact) => fact.id),
    (left, right) => pair(left, right, crossed),
    settings.scoreMode,
  )));

  // Zamroź też pary other–other potrzebne po add/fusion, aby kolejność
  // operacji silnika nie wpływała na losowanie wag.
  const allFacts = [...source.facts, ...otherFacts];
  const factSimilarities = new Map<string, number>();
  for (let i = 0; i < allFacts.length; i += 1) {
    for (let j = i; j < allFacts.length; j += 1) {
      const left = allFacts[i].id;
      const right = allFacts[j].id;
      factSimilarities.set(factPairKey(left, right), pair(left, right, crossed));
    }
  }

  return {
    settings,
    sourceFacts: source.facts,
    otherFacts,
    factMatrix,
    rowSentences,
    columnSentences,
    sentenceMatrix,
    scoreMode: settings.scoreMode,
    factSimilarities,
  };
}

function factPairKey(left: string, right: string): string {
  return JSON.stringify([left, right].sort());
}

function similarityOf(world: PlayWorld, left: string, right: string): number {
  const value = world.factSimilarities.get(factPairKey(left, right));
  if (value === undefined) throw new Error(`Brak podobieństwa faktów ${left} / ${right}`);
  return value;
}

export function scorePlaySentences(world: PlayWorld, row: BuiltSentence, column: BuiltSentence): number {
  return scoreFacts(
    row.facts.map((fact) => fact.id),
    column.facts.map((fact) => fact.id),
    (left, right) => similarityOf(world, left, right),
    world.scoreMode,
  );
}

export function alignmentOf(world: PlayWorld, row: BuiltSentence, column: BuiltSentence): FactLink[] {
  const rowIds = row.facts.map((fact) => fact.id);
  const columnIds = column.facts.map((fact) => fact.id);
  if (world.scoreMode === "pairs" || rowIds.length === 0 || columnIds.length === 0) return [];
  const similarity = (source: string, incoming: string) => similarityOf(world, source, incoming);
  if (world.scoreMode === "best") {
    return columnIds.map((incoming) => {
      let source = rowIds[0];
      let sim = -Infinity;
      for (const item of rowIds) {
        const value = similarity(item, incoming);
        if (value > sim || (value === sim && item.localeCompare(source) < 0)) {
          sim = value;
          source = item;
        }
      }
      return { incoming, source, sim };
    });
  }
  return matchedFacts(rowIds, columnIds, similarity).links;
}

export function rescorePlay(world: PlayWorld, scoreMode: ScoreMode): PlayWorld {
  const next: PlayWorld = {
    ...world,
    scoreMode,
    settings: { ...world.settings, scoreMode },
  };
  next.sentenceMatrix = world.rowSentences.map((row) => world.columnSentences.map((column) => scorePlaySentences(next, row, column)));
  return next;
}

/** Kopiec z indeksem pozycji: heapify O(n), zmiana/usunięcie klucza O(log n). */
class IndexedHeap<T extends { id: string }> {
  private items: T[];
  private positions = new Map<string, number>();
  private better: (left: T, right: T) => boolean;

  constructor(items: T[], better: (left: T, right: T) => boolean) {
    this.items = [...items];
    this.better = better;
    this.items.forEach((item, index) => this.positions.set(item.id, index));
    for (let i = Math.floor(items.length / 2) - 1; i >= 0; i -= 1) this.down(i);
  }

  peek(): T | undefined { return this.items[0]; }
  values(): T[] { return [...this.items]; }

  private swap(a: number, b: number) {
    [this.items[a], this.items[b]] = [this.items[b], this.items[a]];
    this.positions.set(this.items[a].id, a);
    this.positions.set(this.items[b].id, b);
  }

  private up(index: number): number {
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (!this.better(this.items[index], this.items[parent])) break;
      this.swap(index, parent);
      index = parent;
    }
    return index;
  }

  private down(index: number) {
    while (2 * index + 1 < this.items.length) {
      let child = 2 * index + 1;
      if (child + 1 < this.items.length && this.better(this.items[child + 1], this.items[child])) child += 1;
      if (!this.better(this.items[child], this.items[index])) break;
      this.swap(index, child);
      index = child;
    }
  }

  set(item: T) {
    const index = this.positions.get(item.id) ?? this.items.length;
    this.items[index] = item;
    this.positions.set(item.id, index);
    this.down(this.up(index));
  }

  remove(id: string) {
    const index = this.positions.get(id);
    if (index === undefined) return;
    const last = this.items.pop()!;
    this.positions.delete(id);
    if (index < this.items.length) {
      this.items[index] = last;
      this.positions.set(last.id, index);
      this.down(this.up(index));
    }
  }
}

export type PlayCandidate = { id: string; target: string | null; sim: number; label: PlayLabel };
export type PlayOperation = PlayCandidate & {
  incoming: string;
  targetBefore: string | null;
  result: string | null;
  comparisons: number;
};
export type PlayEngineView = {
  source: BuiltSentence[];
  pending: BuiltSentence[];
  heap: PlayCandidate[];
  log: PlayOperation[];
  initialComparisons: number;
  updatedComparisons: number;
  done: boolean;
};

const labelPriority: Record<PlayLabel, number> = { D: 0, F: 1, A: 2, R: 3 };
export function comparePlayCandidates(left: PlayCandidate, right: PlayCandidate): number {
  return labelPriority[left.label] - labelPriority[right.label]
    || right.sim - left.sim || left.id.localeCompare(right.id)
    || (left.target ?? "").localeCompare(right.target ?? "");
}

/** Każda kolumna ma kopiec dopasowań; globalny kopiec wybiera operację. */
export function createPlayEngine(world: PlayWorld) {
  const clone = (sentence: BuiltSentence): BuiltSentence => ({
    ...sentence, facts: sentence.facts.map((fact) => ({ ...fact })),
  });
  const source = new Map(world.rowSentences.map((sentence) => [sentence.id, clone(sentence)]));
  const order = [...source.keys()];
  const pending = new Map(world.columnSentences.map((sentence) => [sentence.id, clone(sentence)]));
  const matches = new Map<string, IndexedHeap<{ id: string; sim: number }>>();
  const log: PlayOperation[] = [];
  const initialComparisons = source.size * pending.size;
  let updatedComparisons = 0;

  function candidate(id: string): PlayCandidate {
    const best = matches.get(id)!.peek();
    return { id, target: best?.id ?? null, sim: best?.sim ?? 0,
      label: best ? labelSimilarity(best.sim, world.settings) : "A" };
  }

  world.columnSentences.forEach((column, columnIndex) => {
    const pairs = world.rowSentences.map((row, rowIndex) => ({
      id: row.id, sim: world.sentenceMatrix[rowIndex][columnIndex],
    }));
    matches.set(column.id, new IndexedHeap(pairs,
      (left, right) => left.sim > right.sim || (left.sim === right.sim && left.id.localeCompare(right.id) < 0)));
  });
  // Budowa od dołu zamiast kolejnych insertów: liniowo względem liczby wpisów.
  const heap = new IndexedHeap([...pending.keys()].map(candidate),
    (left, right) => comparePlayCandidates(left, right) < 0);

  function snapshot(): PlayEngineView {
    return {
      source: order.map((id) => clone(source.get(id)!)), pending: [...pending.values()].map(clone),
      heap: heap.values().map((item) => ({ ...item })), log: log.map((item) => ({ ...item })),
      initialComparisons, updatedComparisons, done: pending.size === 0,
    };
  }

  function applyNext(): void {
    const selected = heap.peek();
    if (!selected) return;
    const incoming = pending.get(selected.id)!;
    const target = selected.target === null ? undefined : source.get(selected.target);
    pending.delete(selected.id);
    matches.delete(selected.id);
    heap.remove(selected.id);
    let changed: BuiltSentence | undefined;
    if (selected.label === "F" && target) {
      const facts = [...new Map([...target.facts, ...incoming.facts].map((fact) => [fact.id, fact])).values()];
      changed = { ...target, facts, text: facts.map((fact) => fact.id).join(" + ") };
    } else if (selected.label === "A") {
      changed = clone(incoming);
    }
    if (changed) {
      const isNew = !source.has(changed.id);
      source.set(changed.id, changed);
      if (isNew) {
        const at = selected.target === null ? -1 : order.indexOf(selected.target);
        if (at < 0) order.push(changed.id);
        else order.splice(at + 1, 0, changed.id);
      }
      // Tylko nowy/zmieniony wiersz. Inne podobieństwa zostają w kopcach.
      for (const column of pending.values()) {
        matches.get(column.id)!.set({ id: changed.id, sim: scorePlaySentences(world, changed, column) });
        heap.set(candidate(column.id));
      }
      updatedComparisons += pending.size;
    }
    log.push({ ...selected, incoming: incoming.text, targetBefore: target?.text ?? null,
      result: changed?.text ?? null, comparisons: changed ? pending.size : 0 });
  }

  function step(): PlayEngineView {
    applyNext();
    return snapshot();
  }

  function run(): PlayEngineView {
    while (pending.size > 0) applyNext();
    return snapshot();
  }

  return { snapshot, step, run };
}

export type PlayAssessment = {
  kept: string[];
  missing: string[];
  copied: { id: string; facts: string[] }[];
  noise: string[];
  redundant: { id: string; inside: string }[];
  finalIds: string[];
  document: string[];
  success: boolean;
};

function factIds(sentence: BuiltSentence): string[] {
  return sentence.facts.map((fact) => fact.id);
}

function isFactSubset(left: Set<string>, right: Set<string>): boolean {
  if (left.size > right.size) return false;
  for (const id of left) if (!right.has(id)) return false;
  return true;
}

/** Ocena dokumentu po całym scalaniu, na faktach syntetycznych. */
export function assessPlay(world: PlayWorld): PlayAssessment {
  const final = createPlayEngine(world).run();
  const initial = new Set(world.rowSentences.flatMap(factIds));
  const finalFacts = new Set(final.source.flatMap(factIds));
  const novel = [...new Set(world.columnSentences.flatMap((sentence) => factIds(sentence).filter((id) => {
    const fact = sentence.facts.find((item) => item.id === id);
    return fact?.article !== "X" && !initial.has(id);
  })))].sort();
  const added = new Set(final.log.filter((operation) => operation.label === "A").map((operation) => operation.id));
  const copied = final.source.flatMap((sentence) => {
    if (!added.has(sentence.id)) return [];
    const facts = factIds(sentence).filter((id) => initial.has(id));
    return facts.length > 0 ? [{ id: sentence.id, facts }] : [];
  });
  const noise = [...new Set(final.source.flatMap((sentence) => sentence.facts.filter((fact) => fact.article === "X").map((fact) => fact.id)))].sort();
  const sets = final.source.map((sentence) => ({ id: sentence.id, facts: new Set(factIds(sentence)) }));
  const redundant: { id: string; inside: string }[] = [];
  for (let i = 0; i < sets.length; i += 1) {
    for (let j = 0; j < sets.length; j += 1) {
      if (i === j || sets[i].facts.size === 0) continue;
      const sameSize = sets[i].facts.size === sets[j].facts.size;
      if (!isFactSubset(sets[i].facts, sets[j].facts)) continue;
      if (sets[i].facts.size < sets[j].facts.size || (sameSize && i > j)) {
        redundant.push({ id: sets[i].id, inside: sets[j].id });
        break;
      }
    }
  }
  const missing = novel.filter((id) => !finalFacts.has(id));
  return {
    kept: novel.filter((id) => finalFacts.has(id)),
    missing,
    copied,
    noise,
    redundant,
    finalIds: [...finalFacts].sort(),
    document: final.source.map((sentence) => `${sentence.id}: ${sentence.text}`),
    success: missing.length === 0 && copied.length === 0 && noise.length === 0 && redundant.length === 0,
  };
}

export type MetricId = "noise" | "coverage" | "novel" | "copies" | "subsets" | "success";

export const BENCHMARK_METRICS: { id: MetricId; label: string; formula: string; about: string }[] = [
  {
    id: "noise",
    label: "Szum odpadł",
    formula: "1 − |fakty X w dokumencie| / |fakty X w zdaniach|. Brak szumu w zdaniach daje 1.",
    about: "Pyta, czy fakty nie na temat zniknęły z gotowego artykułu. Fakty X to szum. Od jedynki odejmujemy iloraz: ile różnych faktów X zostało w dokumencie, przez ile różnych faktów X w ogóle weszło do zdań, także do zdań potem odrzuconych. 1 znaczy, że nie został żaden szum. 0 znaczy, że został każdy. Gdy żadne zdanie nie ma szumu, wynik wynosi 1.",
  },
  {
    id: "coverage",
    label: "Pokrycie artykułu",
    formula: "|fakty na temat w dokumencie| / |fakty na temat wpisane w zdania|.",
    about: "Pyta, czy każdy fakt na temat, który został wpisany w jakiekolwiek zdanie, jest w dokumencie końcowym. Licznik to różne fakty artykułów innych niż X obecne po scaleniu. Mianownik to takie same fakty we wszystkich zdaniach przed scalaniem, także w kolejce. Fakt wstrzyknięty do źródła ma ten sam identyfikator co oryginał, więc liczy się raz. 1 znaczy pełne pokrycie. Gdy nie ma faktów na temat, wynik wynosi 1.",
  },
  {
    id: "novel",
    label: "Nowe fakty zostały",
    formula: "|nowe fakty w dokumencie| / |nowe fakty|.",
    about: "Nowy fakt pochodzi ze zdania przychodzącego, nie jest szumem i nie występował w początkowych zdaniach źródła. Wynik to ile takich faktów zostało w dokumencie, podzielone przez ile ich było. Kopia włożona do źródła jeszcze przed budową zdań jest już w źródle, więc nie liczy się jako nowa. 1 znaczy, że żaden nowy fakt nie zginął. Gdy nowych faktów nie ma, wynik wynosi 1.",
  },
  {
    id: "copies",
    label: "Bez skopiowanych duplikatów",
    formula: "1, gdy żadne dodane zdanie nie powtarza faktu źródła. Inaczej 0.",
    about: "Patrzy tylko na zdania wstawione operacją Add. Wynik 1, gdy żadne z nich nie zawiera faktu, który początkowe źródło już miało. Wynik 0, gdy choć jedno dodane zdanie powtarza taki fakt. Nie ma wartości pośredniej.",
  },
  {
    id: "subsets",
    label: "Bez podzbiorów",
    formula: "1, gdy żadne zdanie nie zawiera się w innym. Inaczej 0.",
    about: "Wynik 1, gdy żadne zdanie końcowe nie ma wszystkich swoich faktów w innym zdaniu. Przy dwóch identycznych zestawach za podzbiór brane jest późniejsze zdanie. Wynik 0, gdy takie zagnieżdżenie występuje. Nie ma wartości pośredniej.",
  },
  {
    id: "success",
    label: "Wszystkie warunki",
    formula: "1 tylko wtedy, gdy cztery warunki oceny dokumentu zachodzą naraz.",
    about: "Wynik 1 tylko wtedy, gdy naraz zostały wszystkie nowe fakty, żadne dodane zdanie nie skopiowało faktu źródła, nie został żaden szum i żadne zdanie nie zawiera się w innym. Inaczej 0. To nie jest średnia pozostałych metryk.",
  },
];

function ratio(hit: number, total: number): number {
  return total === 0 ? 1 : hit / total;
}

export function measurePlay(world: PlayWorld, report = assessPlay(world)): Record<MetricId, number> {
  const final = new Set(report.finalIds);
  const sentences = [...world.rowSentences, ...world.columnSentences];
  const noise = new Set<string>();
  const topic = new Set<string>();
  for (const sentence of sentences) {
    for (const fact of sentence.facts) {
      if (fact.article === "X") noise.add(fact.id);
      else topic.add(fact.id);
    }
  }
  let noiseKept = 0;
  for (const id of noise) if (final.has(id)) noiseKept += 1;
  let covered = 0;
  for (const id of topic) if (final.has(id)) covered += 1;
  const novelTotal = report.kept.length + report.missing.length;
  return {
    noise: 1 - (noise.size === 0 ? 0 : noiseKept / noise.size),
    coverage: ratio(covered, topic.size),
    novel: ratio(report.kept.length, novelTotal),
    copies: report.copied.length === 0 ? 1 : 0,
    subsets: report.redundant.length === 0 ? 1 : 0,
    success: report.success ? 1 : 0,
  };
}

function benchmarkRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type BenchExample = {
  index: number;
  scores: Record<MetricId, number>;
  missing: string[];
  noise: string[];
  copied: string[];
  redundant: string[];
  document: string[];
};

export type BenchReport = {
  runs: number;
  metric: MetricId;
  directed: DirectedInject | null;
  means: Record<MetricId, number>;
  chosen: number[];
  examples: BenchExample[];
};

export function runBenchmark(
  settings: PlaySettings,
  options: { runs: number; metric: MetricId; directed: DirectedInject | null },
): BenchReport {
  const runs = Math.max(1, Math.min(200, Math.round(options.runs) || 1));
  const metric = BENCHMARK_METRICS.some((item) => item.id === options.metric) ? options.metric : "success";
  const totals: Record<MetricId, number> = { noise: 0, coverage: 0, novel: 0, copies: 0, subsets: 0, success: 0 };
  const chosen: number[] = [];
  const examples: BenchExample[] = [];
  for (let index = 0; index < runs; index += 1) {
    const world = generatePlay(settings, benchmarkRng(index + 1), { directed: options.directed });
    const assessed = assessPlay(world);
    const scores = measurePlay(world, assessed);
    (Object.keys(totals) as MetricId[]).forEach((id) => {
      totals[id] += scores[id];
    });
    chosen.push(scores[metric]);
    examples.push({
      index: index + 1,
      scores,
      missing: assessed.missing,
      noise: assessed.noise,
      copied: assessed.copied.map((item) => `${item.id}: ${item.facts.join(", ")}`),
      redundant: assessed.redundant.map((item) => `${item.id} zawiera się w ${item.inside}`),
      document: assessed.document,
    });
  }
  const means = { ...totals };
  (Object.keys(means) as MetricId[]).forEach((id) => {
    means[id] /= runs;
  });
  return { runs, metric, directed: options.directed, means, chosen, examples };
}
