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
  bestMatch: boolean;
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
  bestMatch: boolean;
};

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
  bestMatch: false,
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
    bestMatch: input.bestMatch,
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

export function scoreFacts(
  rowFacts: string[],
  columnFacts: string[],
  similarity: (rowId: string, columnId: string) => number,
  bestMatch: boolean,
): number {
  if (rowFacts.length === 0 || columnFacts.length === 0) return 0;
  if (!bestMatch) {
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
  let sum = 0;
  for (const column of columnFacts) {
    let best = -Infinity;
    for (const row of rowFacts) best = Math.max(best, similarity(row, column));
    sum += best;
  }
  return sum / columnFacts.length;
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

export function generatePlay(input: PlaySettings, rng: () => number = Math.random): PlayWorld {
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
    const article = left.article === source.id ? right.article : left.article;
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
  for (const group of groups) {
    if (group.inject <= 0) continue;
    for (const fact of group.facts) {
      for (const target of injectionTargets(group.id, onTopic)) {
        if (rng() < group.inject) insertFact(sequences.get(target)!, fact, rng);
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
    settings.bestMatch,
  )));

  return {
    settings,
    sourceFacts: source.facts,
    otherFacts,
    factMatrix,
    rowSentences,
    columnSentences,
    sentenceMatrix,
    bestMatch: settings.bestMatch,
  };
}
