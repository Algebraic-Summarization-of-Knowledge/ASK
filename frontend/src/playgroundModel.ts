export type DocSetup = {
  id: string;
  facts: number;
  simFrom: number;
  simTo: number;
  inject: number;
};

export type ClassMix = { a: number; negA: number; b: number };

export type PlayDisplay = {
  aCoverage: boolean;
  bEntered: boolean;
  negA: boolean;
  purity: boolean;
};

export type PlaySettings = {
  docs: DocSetup[];
  noiseFacts: number;
  noiseFrom: number;
  noiseTo: number;
  noiseInject: number;
  /** Playground klas A / B / −A. Benchmark zostawia false i liniowy zanik w artykule. */
  classes: boolean;
  lambda: number;
  /** Wewnątrz klasy A: kształt z badań zamiast losowania z zakresu od–do. */
  researchIntra: boolean;
  /** Waga sąsiadów klasy A, gdy włączony jest kształt z badań. */
  researchNear: number;
  /** Waga dalszych faktów klasy A, gdy włączony jest kształt z badań. */
  researchFloor: number;
  /** Waga sąsiadów klasy B, gdy włączony jest kształt z badań. */
  researchNearB: number;
  /** Waga dalszych faktów klasy B, gdy włączony jest kształt z badań. */
  researchFloorB: number;
  /** Waga sąsiadów klasy −A (X), gdy włączony jest kształt z badań. */
  researchNearX: number;
  /** Waga dalszych faktów klasy −A (X), gdy włączony jest kształt z badań. */
  researchFloorX: number;
  /** Procent faktów A wymienianych z tyloma faktami B. */
  swapPercent: number;
  /** 60/20/20 dzieli fakty B, które zostały po zamianie. Suma to 100% tej reszty. */
  classMix: ClassMix;
  display: PlayDisplay;
  window: number;
  /** O ile indeksów przesuwa się kolejne okno. 1 daje 0–9, potem 1–10. */
  windowStep: number;
  randomN: boolean;
  /** Ten sam fakt może wejść do jednego zdania więcej niż raz. */
  repeatFacts: boolean;
  factsPerSentence: number;
  /** Jedna jednostka klasy jest jednym zdaniem. Bez okna i bez kilku faktów w zdaniu. */
  sentenceUnits: boolean;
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
  classes: false,
  lambda: 0.14,
  researchIntra: false,
  researchNear: 0.47,
  researchFloor: 0.38,
  researchNearB: 0.47,
  researchFloorB: 0.38,
  researchNearX: 0.47,
  researchFloorX: 0.38,
  swapPercent: 20,
  classMix: { a: 60, negA: 20, b: 20 },
  display: { aCoverage: true, bEntered: true, negA: true, purity: true },
  window: 10,
  windowStep: 1,
  randomN: true,
  repeatFacts: false,
  factsPerSentence: 3,
  sentenceUnits: false,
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
    windowStep: Math.max(1, Math.round(Number.isFinite(input.windowStep) ? input.windowStep : 1) || 1),
    repeatFacts: input.repeatFacts === true,
    factsPerSentence: input.sentenceUnits === true ? 1 : Math.max(1, Math.round(input.factsPerSentence) || 1),
    sentenceUnits: input.sentenceUnits === true,
    randomN: input.sentenceUnits === true ? false : input.randomN,
    scoreMode: input.scoreMode === "best" || input.scoreMode === "match" ? input.scoreMode : "pairs",
    duplicateFrom: duplicate.from,
    duplicateTo: duplicate.to,
    fusionFrom: fusion.from,
    fusionTo: fusion.to,
    addFrom: add.from,
    addTo: add.to,
    rejectFrom: reject.from,
    rejectTo: reject.to,
    classes: input.classes === true,
    lambda: Math.max(0, Number.isFinite(input.lambda) ? input.lambda : PLAY_DEFAULTS.lambda),
    researchIntra: input.researchIntra === true,
    researchNear: clamp(Number.isFinite(input.researchNear) ? input.researchNear : PLAY_DEFAULTS.researchNear, -1, 1),
    researchFloor: clamp(Number.isFinite(input.researchFloor) ? input.researchFloor : PLAY_DEFAULTS.researchFloor, -1, 1),
    researchNearB: clamp(Number.isFinite(input.researchNearB) ? input.researchNearB : PLAY_DEFAULTS.researchNearB, -1, 1),
    researchFloorB: clamp(Number.isFinite(input.researchFloorB) ? input.researchFloorB : PLAY_DEFAULTS.researchFloorB, -1, 1),
    researchNearX: clamp(Number.isFinite(input.researchNearX) ? input.researchNearX : PLAY_DEFAULTS.researchNearX, 0, 1),
    researchFloorX: clamp(Number.isFinite(input.researchFloorX) ? input.researchFloorX : PLAY_DEFAULTS.researchFloorX, 0, 1),
    swapPercent: clamp(Math.round(Number.isFinite(input.swapPercent) ? input.swapPercent : PLAY_DEFAULTS.swapPercent), 0, 100),
    classMix: normalizeClassMix(input.classMix),
    display: displayOf(input.display),
  };
}

function displayOf(display: PlayDisplay | undefined): PlayDisplay {
  const source = display ?? PLAY_DEFAULTS.display;
  return {
    aCoverage: source.aCoverage !== false,
    bEntered: source.bEntered !== false,
    negA: source.negA !== false,
    purity: source.purity !== false,
  };
}

const MIX_KEYS: (keyof ClassMix)[] = ["a", "negA", "b"];

/** Zmiana jednego udziału zbioru B przelicza pozostałe tak, żeby suma została 100. */
export function balanceClassMix(mix: ClassMix, key: keyof ClassMix, value: number): ClassMix {
  const clamped = clamp(Math.round(Number.isFinite(value) ? value : 0), 0, 100);
  const others = MIX_KEYS.filter((item) => item !== key);
  const rest = 100 - clamped;
  const prev = others.reduce((sum, item) => sum + (Number.isFinite(mix[item]) ? mix[item] : 0), 0);
  const next: ClassMix = { a: mix.a, negA: mix.negA, b: mix.b, [key]: clamped };
  if (prev <= 0) {
    next[others[0]] = rest;
    next[others[1]] = 0;
    return next;
  }
  const parts = others.map((item) => {
    const exact = (mix[item] / prev) * rest;
    return { item, exact, floor: Math.floor(exact) };
  });
  let left = rest - parts.reduce((sum, part) => sum + part.floor, 0);
  const order = new Map(others.map((item, index) => [item, index]));
  for (const part of [...parts].sort((leftPart, rightPart) =>
    (rightPart.exact - rightPart.floor) - (leftPart.exact - leftPart.floor)
    || (order.get(leftPart.item)! - order.get(rightPart.item)!))) {
    if (left <= 0) break;
    part.floor += 1;
    left -= 1;
  }
  for (const part of parts) next[part.item] = part.floor;
  return next;
}

function normalizeClassMix(mix: ClassMix | undefined): ClassMix {
  const source = mix ?? PLAY_DEFAULTS.classMix;
  const rounded: ClassMix = {
    a: clamp(Math.round(Number.isFinite(source.a) ? source.a : 0), 0, 100),
    negA: clamp(Math.round(Number.isFinite(source.negA) ? source.negA : 0), 0, 100),
    b: clamp(Math.round(Number.isFinite(source.b) ? source.b : 0), 0, 100),
  };
  if (rounded.a + rounded.negA + rounded.b === 100) return rounded;
  return balanceClassMix(rounded, "a", rounded.a);
}

/** Relacja faktów o indeksach odległych o `distance` w jednej klasie: do + (od − do) · e^(−λ|i−j|). */
export function classDecay(simFrom: number, simTo: number, lambda: number, distance: number): number {
  const weight = Math.exp(-Math.max(0, lambda) * Math.abs(distance));
  return simTo + (simFrom - simTo) * weight;
}

/** Średni cosinus par zdań DiverseSumm, artykuły 40–60 zdań, odległość 1…39. Każdy artykuł ma równą wagę. */
export const COHORT_INTRA = [
  0.34551106484588934, 0.3078354242490007, 0.29201174963628485, 0.2815690031892048, 0.27770685513837795,
  0.2700639507426077, 0.2665944737397013, 0.26109663074834033, 0.26049396030223526, 0.25824403733488416,
  0.255919747835753, 0.2539706622943145, 0.25449600657888666, 0.2534845872177974, 0.25315335710662684,
  0.24971743847911748, 0.25211172148628547, 0.2525160738845456, 0.25101221612063696, 0.24806048130913505,
  0.24891095687855863, 0.2520288969706855, 0.2484235804158091, 0.2505009903407738, 0.2492016340284035,
  0.24669631044468607, 0.24700146770885312, 0.2495148336067397, 0.2507707759274649, 0.2498388431976029,
  0.24896309081868587, 0.24910603065390602, 0.24918305040779723, 0.2527209940321774, 0.25134485070877843,
  0.24747338950216685, 0.2502254635606975, 0.24429349959965146, 0.24204653870931675,
];

/** Odległość 0 to ten sam fakt. Dalej średnia z badania, a poza zmierzonym zakresem ostatni punkt. */
export function cohortIntra(distance: number): number {
  const gap = Math.abs(distance);
  if (gap <= 0) return 1;
  return COHORT_INTRA[Math.min(COHORT_INTRA.length, Math.ceil(gap)) - 1];
}

/** Średnia wszystkich par w artykule. Nadwyżka sąsiadów nad tym poziomem to około 0,083. */
export const COHORT_BASELINE = 0.2627958984174419;

/** 1 przy sąsiadach, 0 gdy średnia z badania schodzi do poziomu tematu (około 8. pozycji). */
export function cohortExcess(distance: number): number {
  const gap = Math.abs(distance);
  if (gap <= 0) return 1;
  const span = COHORT_INTRA[0] - COHORT_BASELINE;
  return clamp((cohortIntra(gap) - COHORT_BASELINE) / span, 0, 1);
}

/** Podgląd tabeli: przekątna 1, poza nią jedna stała próbka z zakresu od–do. */
export function classBandPreview(from: number, to: number, row: number, column: number): number {
  if (row === column) return 1;
  const low = Math.min(from, to);
  const high = Math.max(from, to);
  const left = Math.min(row, column);
  const right = Math.max(row, column);
  const unit = Math.sin(left * 12.9898 + right * 78.233) * 43758.5453;
  return low + (unit - Math.floor(unit)) * (high - low);
}

/** Podgląd pary z dwóch różnych klas. Ten sam indeks nie oznacza tego samego faktu. */
export function classCrossPreview(from: number, to: number, row: number, column: number): number {
  const low = Math.max(0, Math.min(from, to));
  const high = Math.max(0, Math.max(from, to));
  const unit = Math.sin(row * 12.9898 + column * 78.233) * 43758.5453;
  return low + (unit - Math.floor(unit)) * (high - low);
}

/**
 * Kształt z badań. Ten sam fakt to 1. Od odległości 1 waga to „dalej” + nadwyżka · („sąsiedzi” − „dalej”).
 * Przy `center` sąsiedzi i podłoga siedzą ciasno wokół środka zakresu B, a sam zakres zostaje do losowania par z klasą A.
 */
export function intraClass(
  research: boolean,
  simFrom: number,
  simTo: number,
  lambda: number,
  distance: number,
  center = false,
): number {
  if (!research) return classDecay(simFrom, simTo, lambda, distance);
  if (Math.abs(distance) <= 1e-12) return 1;
  const excess = cohortExcess(distance);
  const mid = (simFrom + simTo) / 2;
  const near = center ? mid + 0.045 : simFrom;
  const floor = center ? mid - 0.045 : simTo;
  return floor + excess * (near - floor);
}

/** Ustawienia playgroundu: klasy zamiast artykułów A, B i X. */
export const CLASS_PLAY_DEFAULTS: PlaySettings = {
  ...PLAY_DEFAULTS,
  classes: true,
  lambda: 0.14,
  researchIntra: false,
  researchNear: 0.47,
  researchFloor: 0.38,
  researchNearB: 0.47,
  researchFloorB: 0.38,
  researchNearX: 0.47,
  researchFloorX: 0.38,
  scoreMode: "best",
  docs: [
    { id: "A", facts: 100, simFrom: 1, simTo: 0, inject: 0 },
    { id: "B", facts: 100, simFrom: 0.25, simTo: -0.25, inject: 0 },
  ],
  noiseFacts: 100,
  noiseFrom: 0,
  noiseTo: 0.1,
  noiseInject: 0,
};

/** Te same klasy A, B i −A, ale każda jednostka jest jednym zdaniem. */
export const SENTENCE_PLAY_DEFAULTS: PlaySettings = {
  ...CLASS_PLAY_DEFAULTS,
  sentenceUnits: true,
  factsPerSentence: 1,
  randomN: false,
};

export function nextArticleId(ids: string[]): string | null {
  const used = new Set(ids);
  for (let code = 66; code <= 90; code += 1) {
    const letter = String.fromCharCode(code);
    if (letter === "X" || used.has(letter)) continue;
    return letter;
  }
  return null;
}

export function windowsOf<T>(items: T[], size: number, step = 1): T[][] {
  if (items.length === 0) return [];
  const width = Math.max(1, Math.round(size));
  const stride = Math.max(1, Math.round(step) || 1);
  if (items.length <= width) return [items.slice()];
  const windows: T[][] = [];
  for (let start = 0; start + width <= items.length; start += stride) {
    windows.push(items.slice(start, start + width));
  }
  return windows;
}

/** Liczba faktów w zdaniu. Losowo: każda wartość od 1 do n. Bez powtórzeń n nie przekracza okna. */
export function drawCount(
  windowLength: number,
  maxFacts: number,
  random: boolean,
  rng: () => number,
  replace = false,
): number {
  const n = Math.max(1, Math.round(maxFacts) || 1);
  const upper = replace ? n : Math.max(1, Math.min(Math.max(1, windowLength), n));
  if (!random) return upper;
  return 1 + Math.floor(rng() * upper);
}

function uniform(rng: () => number, from: number, to: number): number {
  const low = Math.min(from, to);
  const high = Math.max(from, to);
  return low + rng() * (high - low);
}

/** Jedna wylosowana waga na parę faktów. Znak minus daje relację klasy −A. */
function drawClassPair(
  crossed: Map<string, number>,
  rng: () => number,
  leftId: string,
  rightId: string,
  from: number,
  to: number,
  sign: number,
): number {
  const key = [leftId, rightId].sort().join("|");
  const stored = crossed.get(key);
  if (stored !== undefined) return stored;
  const value = sign * uniform(rng, from, to);
  crossed.set(key, value);
  return value;
}

function makeFacts(article: string, count: number, sentences = false): Fact[] {
  const mark = sentences ? "S" : "F";
  return Array.from({ length: count }, (_, index) => ({
    id: `${article}${mark}${index + 1}`,
    article,
    index,
  }));
}

function shuffleTake(facts: Fact[], count: number, rng: () => number): Fact[] {
  const copy = facts.slice();
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    const item = copy[index];
    copy[index] = copy[swap];
    copy[swap] = item;
  }
  return copy.slice(0, Math.max(0, Math.min(Math.round(count), copy.length)));
}

function cycleFacts(facts: Fact[], count: number): Fact[] {
  if (count <= 0 || facts.length === 0) return [];
  return Array.from({ length: count }, (_, index) => facts[index % facts.length]);
}

function allocateSlots(total: number, weights: number[]): number[] {
  if (total <= 0) return weights.map(() => 0);
  const sum = weights.reduce((acc, value) => acc + Math.max(0, value), 0);
  if (sum <= 0) return [total, ...weights.slice(1).map(() => 0)];
  const raw = weights.map((weight) => (Math.max(0, weight) / sum) * total);
  const slots = raw.map((value) => Math.floor(value));
  let left = total - slots.reduce((acc, value) => acc + value, 0);
  const order = raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((leftPart, rightPart) => rightPart.fraction - leftPart.fraction || leftPart.index - rightPart.index);
  for (const item of order) {
    if (left <= 0) break;
    slots[item.index] += 1;
    left -= 1;
  }
  return slots;
}

/** 100% to fakty B po zamianie. Wymienione A dokładamy obok i idą dalej do scalania. */
function mixClassSequences(
  poolA: Fact[],
  poolB: Fact[],
  poolX: Fact[],
  settings: PlaySettings,
  rng: () => number,
): { sourceA: Fact[]; mixedB: Fact[] } {
  const swapCount = Math.min(
    poolA.length,
    poolB.length,
    Math.round(poolA.length * clamp(settings.swapPercent, 0, 100) / 100),
  );
  const pickedA = shuffleTake(poolA, swapCount, rng);
  const pickedB = shuffleTake(poolB, swapCount, rng);
  const partner = new Map(pickedA.map((fact, index) => [fact.id, pickedB[index]]));
  const swappedB = new Set(pickedB.map((fact) => fact.id));
  const sourceA = poolA.map((fact) => partner.get(fact.id) ?? fact);
  const stayedA = poolA.filter((fact) => !partner.has(fact.id));
  const stayedB = poolB.filter((fact) => !swappedB.has(fact.id));
  const [aSlots, xSlots, bSlots] = allocateSlots(stayedB.length, [
    settings.classMix.a,
    settings.classMix.negA,
    settings.classMix.b,
  ]);
  const mixedB = [
    ...pickedA,
    ...cycleFacts(stayedA, aSlots),
    ...cycleFacts(poolX, xSlots),
    ...cycleFacts(stayedB, bSlots),
  ];
  return { sourceA, mixedB };
}

function sampleFacts(facts: Fact[], count: number, rng: () => number, replace = false): Fact[] {
  if (facts.length === 0 || count <= 0) return [];
  if (replace) {
    return Array.from({ length: count }, () => facts[Math.floor(rng() * facts.length)])
      .sort((left, right) => left.index - right.index);
  }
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
  if (settings.sentenceUnits) {
    return facts.map((fact, index) => ({
      id: `${article}S${index + 1}`,
      article,
      facts: [fact],
      text: fact.id,
    }));
  }
  return windowsOf(facts, settings.window, settings.windowStep).map((window, index) => {
    const count = drawCount(window.length, settings.factsPerSentence, settings.randomN, rng, settings.repeatFacts);
    const picked = sampleFacts(window, count, rng, settings.repeatFacts);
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
    ...settings.docs.map((doc) => ({ ...doc, facts: makeFacts(doc.id, doc.facts, settings.sentenceUnits) })),
    {
      id: "X",
      simFrom: settings.noiseFrom,
      simTo: settings.noiseTo,
      inject: settings.noiseInject,
      facts: makeFacts("X", settings.noiseFacts, settings.sentenceUnits),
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
      const distance = Math.abs(left.index - right.index);
      if (settings.classes) {
        if (settings.researchIntra) {
          if (left.article === "X") {
            return intraClass(true, settings.researchNearX, settings.researchFloorX, settings.lambda, distance);
          }
          if (left.article === "B") {
            return intraClass(true, settings.researchNearB, settings.researchFloorB, settings.lambda, distance);
          }
          return intraClass(true, settings.researchNear, settings.researchFloor, settings.lambda, distance);
        }
        const drawRange = left.article === "X" ? (rangeOfArticle.get(source.id) ?? range) : range;
        const from = left.article === "X" ? Math.max(0, drawRange.from) : drawRange.from;
        const to = left.article === "X" ? Math.max(0, drawRange.to) : drawRange.to;
        return drawClassPair(crossed, rng, leftId, rightId, from, to, 1);
      }
      const span = Math.max(1, groups.find((group) => group.id === left.article)!.facts.length - 1);
      return decay(range.from, range.to, distance, span);
    }
    const key = [leftId, rightId].sort().join("|");
    const stored = crossed.get(key);
    if (stored !== undefined) return stored;
    const article = left.article === "X" || right.article === "X"
      ? "X"
      : left.article === source.id ? right.article : left.article;
    const range = rangeOfArticle.get(article)!;
    const drawn = uniform(rng, range.from, range.to);
    const value = settings.classes && article === "X" ? Math.max(0, drawn) : drawn;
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
  } else if (settings.classes) {
    const mixed = mixClassSequences(
      groups.find((group) => group.id === "A")?.facts ?? [],
      groups.find((group) => group.id === "B")?.facts ?? [],
      groups.find((group) => group.id === "X")?.facts ?? [],
      settings,
      rng,
    );
    sequences.set("A", mixed.sourceA);
    sequences.set("B", mixed.mixedB);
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

export type TargetPicture = {
  aSentences: number;
  sentences: number;
  aFacts: number;
  aFactsSeen: number;
  bFacts: number;
  bFactsSeen: number;
  negAFacts: number;
  negASeen: number;
  aShare: number;
  finalFacts: number;
};

function countArticle(facts: Iterable<Fact>, article: string): number {
  const ids = new Set<string>();
  for (const fact of facts) if (fact.article === article) ids.add(fact.id);
  return ids.size;
}

/** Liczby artykułu docelowego po scalaniu. */
export function pictureOf(world: PlayWorld): TargetPicture {
  const final = createPlayEngine(world).run();
  const written = [...world.rowSentences, ...world.columnSentences].flatMap((sentence) => sentence.facts);
  const kept = final.source.flatMap((sentence) => sentence.facts);
  const aFacts = countArticle(kept, "A");
  const aFactsSeen = countArticle(written, "A");
  const finalFacts = new Set(kept.map((fact) => fact.id)).size;
  return {
    aSentences: final.source.filter((sentence) => sentence.facts.some((fact) => fact.article === "A")).length,
    sentences: final.source.length,
    aFacts,
    aFactsSeen,
    bFacts: countArticle(kept, "B"),
    bFactsSeen: countArticle(written, "B"),
    negAFacts: countArticle(kept, "X"),
    negASeen: countArticle(written, "X"),
    aShare: finalFacts === 0 ? 1 : aFacts / finalFacts,
    finalFacts,
  };
}

export type ClassExperiment = {
  index: number;
  data: string;
  results: string[];
};

export type ClassExperimentReport = {
  runs: number;
  settings: string[];
  experiments: ClassExperiment[];
  means: { label: string; value: string }[];
};

function percentText(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function describeClassSettings(settings: PlaySettings): string[] {
  const clean = sanitizeSettings(settings);
  const classA = clean.docs.find((doc) => doc.id === "A");
  const classB = clean.docs.find((doc) => doc.id === "B");
  const mode = SCORE_MODES.find((item) => item.id === clean.scoreMode)?.label ?? clean.scoreMode;
  const unit = clean.sentenceUnits ? "zdań" : "faktów";
  const length = clean.sentenceUnits
    ? "Każde zdanie jest jedną jednostką klasy."
    : clean.randomN
      ? `Liczba faktów w zdaniu jest losowana od 1 do ${clean.factsPerSentence}.`
      : `Każde zdanie ma ${clean.factsPerSentence} faktów.`;
  return [
    `Klasa A: ${classA?.facts ?? 0} ${unit}, podobieństwo od ${classA?.simFrom ?? 0} do ${classA?.simTo ?? 0}.`,
    `Klasa B: ${classB?.facts ?? 0} ${unit}, podobieństwo od ${classB?.simFrom ?? 0} do ${classB?.simTo ?? 0}.`,
    `Klasa −A (X): ${clean.noiseFacts} ${unit}, podobieństwo wobec innych klas od ${clean.noiseFrom} do ${clean.noiseTo}.`,
    clean.researchIntra
      ? `Wewnątrz A: ta sama jednostka 1, sąsiedzi ${clean.researchNear}, dalej ${clean.researchFloor}. Wewnątrz B: sąsiedzi ${clean.researchNearB}, dalej ${clean.researchFloorB}. Wewnątrz −A (X): sąsiedzi ${clean.researchNearX}, dalej ${clean.researchFloorX}. Spadek ma kształt nadwyżki z badań i kończy się około 8. pozycji. Pary −A z A albo z B losują się z zakresu −A i nie schodzą poniżej 0.`
      : `Wewnątrz A, B i −A każda para różnych ${clean.sentenceUnits ? "zdań" : "faktów"} losuje wagę z zakresu od–do tej klasy. Dla −A ten zakres wewnątrz klasy jest zakresem A. Ta sama jednostka ma 1. Pary −A z A albo z B losują się z zakresu −A i nie schodzą poniżej 0.`,
    `Zamiana A ↔ B: ${clean.swapPercent}% ${unit} A. Te jednostki A wchodzą do zbioru B poza skład 100%.`,
    `Pozostałe ${unit} B: ${clean.classMix.a}% z reszty A, ${clean.classMix.negA}% z −A (X), ${clean.classMix.b}% własnych ${unit} B.`,
    clean.sentenceUnits ? length : `Okno ${clean.window}, przesunięcie ${clean.windowStep}. ${length} ${clean.repeatFacts ? "Z powtórzeniami w zdaniu." : "Bez powtórzeń w zdaniu."}`,
    `Łączenie podobieństw: ${mode}.`,
    `Progi: D [${clean.duplicateFrom}; ${clean.duplicateTo}], F [${clean.fusionFrom}; ${clean.fusionTo}], Add [${clean.addFrom}; ${clean.addTo}], R [${clean.rejectFrom}; ${clean.rejectTo}].`,
  ];
}

function articleCount(sentences: BuiltSentence[], article: string): number {
  return new Set(sentences.flatMap((sentence) => sentence.facts.filter((fact) => fact.article === article).map((fact) => fact.id))).size;
}

/** Powtarza scalanie na wielu dokumentach z tych samych ustawień. Kolejne losowania mają ziarna 1, 2, … */
export function runClassExperiments(input: PlaySettings, runs: number): ClassExperimentReport {
  const count = Math.max(1, Math.min(200, Math.round(runs) || 1));
  const totals = { sentences: 0, facts: 0, bEntered: 0, negAEntered: 0, negAHits: 0, purity: 0 };
  const experiments: ClassExperiment[] = [];
  for (let index = 0; index < count; index += 1) {
    const world = generatePlay(input, benchmarkRng(index + 1));
    const picture = pictureOf(world);
    const sentences = [...world.rowSentences, ...world.columnSentences];
    const lengths = sentences.map((sentence) => sentence.facts.length);
    const shortest = lengths.length === 0 ? 0 : Math.min(...lengths);
    const longest = lengths.length === 0 ? 0 : Math.max(...lengths);
    const sentenceCoverage = ratio(picture.aSentences, picture.sentences);
    const factCoverage = ratio(picture.aFacts, picture.aFactsSeen);
    totals.sentences += sentenceCoverage;
    totals.facts += factCoverage;
    totals.bEntered += picture.bFacts;
    totals.negAEntered += picture.negAFacts;
    totals.negAHits += picture.negAFacts > 0 ? 1 : 0;
    totals.purity += picture.aShare;
    const fromB = world.columnSentences.filter((sentence) => sentence.article === "B").length;
    const fromN = world.columnSentences.filter((sentence) => sentence.article === "X").length;
    const units = world.settings.sentenceUnits;
    experiments.push({
      index: index + 1,
      data: units
        ? `Zdania: A ${world.rowSentences.length}, B ${fromB}, −A (X) ${fromN}. Zdania klas: A ${articleCount(sentences, "A")}, B ${articleCount(sentences, "B")}, −A (X) ${articleCount(sentences, "X")}. Jedno zdanie klasy na zdanie.`
        : `Zdania: A ${world.rowSentences.length}, B ${fromB}, −A (X) ${fromN}. Fakty w zdaniach: A ${articleCount(sentences, "A")}, B ${articleCount(sentences, "B")}, −A (X) ${articleCount(sentences, "X")}. Długość zdań: ${shortest === longest ? shortest : `${shortest}–${longest}`}.`,
      results: units
        ? [
          `Pokrycie zdań z klasy A: ${picture.aSentences} z ${picture.sentences} (${percentText(sentenceCoverage)}).`,
          `Zdania A w dokumencie: ${picture.aFacts} z ${picture.aFactsSeen} (${percentText(factCoverage)}).`,
          `Zdania B w dokumencie: ${picture.bFacts} z ${picture.bFactsSeen}.`,
          `Zdania −A (X) w dokumencie: ${picture.negAFacts} z ${picture.negASeen}.`,
          `Udział klasy A: ${percentText(picture.aShare)}.`,
        ]
        : [
          `Pokrycie zdań z faktem A: ${picture.aSentences} z ${picture.sentences} (${percentText(sentenceCoverage)}).`,
          `Fakty A w dokumencie: ${picture.aFacts} z ${picture.aFactsSeen} (${percentText(factCoverage)}).`,
          `Fakty B w dokumencie: ${picture.bFacts} z ${picture.bFactsSeen}.`,
          `Fakty −A (X) w dokumencie: ${picture.negAFacts} z ${picture.negASeen}.`,
          `Udział klasy A: ${percentText(picture.aShare)}.`,
        ],
    });
  }
  const units = sanitizeSettings(input).sentenceUnits;
  const means = [
    { label: units ? "Pokrycie zdań z klasy A" : "Pokrycie zdań z faktem A", value: percentText(totals.sentences / count) },
    { label: units ? "Zdania A w dokumencie" : "Fakty A w dokumencie", value: percentText(totals.facts / count) },
    { label: units ? "Zdania B w dokumencie" : "Fakty B w dokumencie", value: (totals.bEntered / count).toFixed(1) },
    { label: units ? "Zdania −A (X) w dokumencie" : "Fakty −A (X) w dokumencie", value: (totals.negAEntered / count).toFixed(1) },
    { label: units ? "Dokumenty ze zdaniem −A (X)" : "Dokumenty z faktem −A (X)", value: `${totals.negAHits} z ${count}` },
    { label: "Udział klasy A", value: percentText(totals.purity / count) },
  ];
  return { runs: count, settings: describeClassSettings(input), experiments, means };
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
