export type AtomKind = "fact" | "infect";

export type Atom = { id: string; kind: AtomKind };

export type Sentence = { id: string; atoms: string[] };

export type Params = {
  seed: number;
  facts: number;
  infects: number;
  sentencesA: number;
  sentencesB: number;
  sentenceMin: number;
  sentenceMax: number;
  pInfect: number;
  onMin: number;
  onMax: number;
  infectSim: number;
  coverAll: boolean;
};

export type Label = "duplicate" | "new" | "fusion" | "reject";

export const DECISION_THRESHOLDS = { duplicate: 0.75, fusion: 0.25, add: -0.25 } as const;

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
  atoms: string[];
  target: string | null;
};

export type Iteration = {
  selected: Decision;
  removed: string[];
  applied: Applied[];
};

export type World = {
  params: Params;
  atoms: Atom[];
  matrix: number[][];
  initialA: Sentence[];
  initialB: Sentence[];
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
};

export const DEFAULTS: Params = {
  seed: 1,
  facts: 5,
  infects: 2,
  sentencesA: 4,
  sentencesB: 6,
  sentenceMin: 1,
  sentenceMax: 3,
  pInfect: 0.25,
  onMin: 0.35,
  onMax: 0.9,
  infectSim: -0.5,
  coverAll: true,
};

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
  const sentenceMax = Math.max(1, Math.round(params.sentenceMax));
  const onMin = clamp(params.onMin, -1, 1);
  const onMax = clamp(Math.max(params.onMax, onMin), -1, 1);
  return {
    ...params,
    seed: Math.round(params.seed) || 1,
    facts,
    infects: Math.max(0, Math.round(params.infects)),
    sentencesA: Math.max(1, Math.round(params.sentencesA)),
    sentencesB: Math.max(1, Math.round(params.sentencesB)),
    sentenceMin: Math.max(1, Math.min(Math.round(params.sentenceMin), sentenceMax, facts)),
    sentenceMax: Math.min(sentenceMax, facts),
    pInfect: clamp(params.pInfect, 0, 1),
    onMin,
    onMax,
    infectSim: clamp(params.infectSim, -1, 1),
  };
}

function pick<T>(rng: () => number, items: T[], count: number): T[] {
  const pool = [...items];
  const chosen: T[] = [];
  while (chosen.length < count && pool.length > 0) {
    const index = Math.floor(rng() * pool.length);
    chosen.push(pool.splice(index, 1)[0]);
  }
  return chosen;
}

function subset(left: string[], right: string[]): boolean {
  const have = new Set(right);
  return left.every((atom) => have.has(atom));
}

function similarity(matrix: number[][], index: Map<string, number>, left: string[], right: string[]): number {
  if (left.length === 0 || right.length === 0) return 0;
  let total = 0;
  for (const a of left) {
    for (const b of right) total += matrix[index.get(a)!][index.get(b)!];
  }
  return clamp(total / (left.length * right.length), -1, 1);
}

function indexOf(atoms: Atom[]): Map<string, number> {
  return new Map(atoms.map((atom, index) => [atom.id, index]));
}

export function sentenceSimilarity(world: World, left: string[], right: string[]): number {
  return similarity(world.matrix, indexOf(world.atoms), left, right);
}

export function similarityDetail(
  world: World,
  left: string[],
  right: string[],
): { sim: number; pairs: { left: string; right: string; value: number }[] } {
  const index = indexOf(world.atoms);
  const pairs: { left: string; right: string; value: number }[] = [];
  for (const a of left) {
    for (const b of right) {
      pairs.push({ left: a, right: b, value: world.matrix[index.get(a)!][index.get(b)!] });
    }
  }
  return { sim: sentenceSimilarity(world, left, right), pairs };
}

export function decisionFromSimilarity(sim: number): Label {
  if (!Number.isFinite(sim) || sim < -1 || sim > 1) {
    throw new RangeError("Similarity must be a finite number between -1 and 1.");
  }
  if (sim >= DECISION_THRESHOLDS.duplicate) return "duplicate";
  if (sim >= DECISION_THRESHOLDS.fusion) return "fusion";
  if (sim >= DECISION_THRESHOLDS.add) return "new";
  return "reject";
}

function decidePair(sentence: Sentence, target: Sentence, sim: number): Decision {
  const label = decisionFromSimilarity(sim);
  const rules = {
    duplicate: { action: "Usunąć duplikat z B", range: `R(a,b) ≥ ${DECISION_THRESHOLDS.duplicate}` },
    fusion: { action: "Scalić parę w A i usunąć wykorzystany fakt z B", range: `${DECISION_THRESHOLDS.fusion} ≤ R(a,b) < ${DECISION_THRESHOLDS.duplicate}` },
    new: { action: "Dodać fakt do A i usunąć go z B", range: `${DECISION_THRESHOLDS.add} ≤ R(a,b) < ${DECISION_THRESHOLDS.fusion}` },
    reject: { action: "Zatrzymać pętlę i pozostawić B bez zmian", range: `R(a,b) < ${DECISION_THRESHOLDS.add}` },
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

export function selectPair(world: World, docA: Sentence[], docB: Sentence[]): Decision | null {
  const index = indexOf(world.atoms);
  let best: { a: Sentence; b: Sentence; sim: number } | null = null;
  // Przy remisie wybieramy najmniejsze ID A, a następnie najmniejsze ID B.
  for (const a of docA) {
    for (const b of docB) {
      const sim = similarity(world.matrix, index, a.atoms, b.atoms);
      if (!best || sim > best.sim || (sim === best.sim &&
        (a.id < best.a.id || (a.id === best.a.id && b.id < best.b.id)))) {
        best = { a, b, sim };
      }
    }
  }
  return best ? decidePair(best.b, best.a, best.sim) : null;
}

function claim(rng: () => number, facts: string[], low: number, high: number): string[] {
  const size = low + Math.floor(rng() * (high - low + 1));
  return pick(rng, facts, Math.min(size, facts.length)).sort();
}

export function generate(input: Params): World {
  const params = sanitize(input);
  const rng = mulberry32(params.seed);
  const facts = Array.from({ length: params.facts }, (_, i) => `f${i + 1}`);
  const infects = Array.from({ length: params.infects }, (_, i) => `x${i + 1}`);
  const atoms: Atom[] = [
    ...facts.map((id) => ({ id, kind: "fact" as const })),
    ...infects.map((id) => ({ id, kind: "infect" as const })),
  ];
  const matrix: number[][] = atoms.map((_, row) => atoms.map((_, col) => (row === col ? 1 : 0)));
  for (let row = 0; row < atoms.length; row += 1) {
    for (let col = row + 1; col < atoms.length; col += 1) {
      const infect = atoms[row].kind === "infect" || atoms[col].kind === "infect";
      const value = infect ? params.infectSim : params.onMin + rng() * (params.onMax - params.onMin);
      matrix[row][col] = value;
      matrix[col][row] = value;
    }
  }
  const a: Sentence[] = [];
  let guard = 0;
  while (a.length < params.sentencesA && guard < 300) {
    guard += 1;
    const atoms = claim(rng, facts, params.sentenceMin, params.sentenceMax);
    const nested = a.some((sentence) => subset(atoms, sentence.atoms) || subset(sentence.atoms, atoms));
    if (!nested) a.push({ id: `A${a.length + 1}`, atoms });
  }
  const b: Sentence[] = [];
  for (let i = 0; i < params.sentencesB; i += 1) {
    if (infects.length > 0 && rng() < params.pInfect) {
      b.push({ id: `B${i + 1}`, atoms: pick(rng, infects, 1) });
    } else {
      b.push({ id: `B${i + 1}`, atoms: claim(rng, facts, params.sentenceMin, params.sentenceMax) });
    }
  }
  if (params.coverAll) {
    const seen = new Set([...a, ...b].flatMap((sentence) => sentence.atoms).filter((atom) => atom.startsWith("f")));
    for (const fact of facts) {
      if (!seen.has(fact)) b.push({ id: `B${b.length + 1}`, atoms: [fact] });
    }
  }
  return { params, atoms, matrix, initialA: a, initialB: b };
}

export function start(world: World): LoopState {
  return {
    world,
    a: world.initialA.map((sentence) => ({ ...sentence, atoms: [...sentence.atoms] })),
    aBeforeCleanup: null,
    b: world.initialB.map((sentence) => ({ ...sentence, atoms: [...sentence.atoms] })),
    iteration: 0,
    comparisons: 0,
    done: false,
    log: [],
    stopReason: null,
  };
}

function union(left: string[], right: string[]): string[] {
  return [...new Set([...left, ...right])].sort();
}

function postprocess(doc: Sentence[]): Sentence[] {
  return doc.filter((sentence, index) => {
    const redundant = doc.some((other, otherIndex) => {
      if (index === otherIndex) return false;

      // Czy wszystkie fakty tego zdania są w drugim?
      if (!subset(sentence.atoms, other.atoms)) return false;

      // Drugie zdanie zawiera więcej faktów - usuń obecne.
      if (!subset(other.atoms, sentence.atoms)) return true;

      // Zdania mają identyczną treść - zachowaj wcześniejsze.
      return otherIndex < index;
    });

    return !redundant;
  });
}

function finish(state: LoopState, stopReason: NonNullable<LoopState["stopReason"]>): LoopState {
  return {
    ...state,
    aBeforeCleanup: state.a,
    a: postprocess(state.a),
    done: true,
    stopReason,
  };
}

export function step(state: LoopState): LoopState {
  if (state.done) return state;
  if (state.b.length === 0) return finish(state, "empty-b");
  if (state.a.length === 0) return finish(state, "empty-a");

  const selected = selectPair(state.world, state.a, state.b)!;
  const a = state.a.map((sentence) => ({ ...sentence, atoms: [...sentence.atoms] }));
  const applied: Applied[] = [];
  if (selected.label === "new") {
    a.push({ id: selected.sentence.id, atoms: [...selected.sentence.atoms] });
    applied.push({ label: "new", sentence: selected.sentence.id, atoms: [...selected.sentence.atoms], target: null });
  } else if (selected.label === "fusion") {
    const target = a.find((sentence) => sentence.id === selected.target)!;
    target.atoms = union(target.atoms, selected.sentence.atoms);
    applied.push({ label: "fusion", sentence: selected.sentence.id, atoms: [...selected.sentence.atoms], target: target.id });
  }
  const next: LoopState = {
    ...state,
    a,
    b: selected.label === "reject" ? state.b : state.b.filter((sentence) => sentence.id !== selected.sentence.id),
    comparisons: state.comparisons + state.a.length * state.b.length,
    iteration: state.iteration + 1,
    log: [...state.log, {
      selected,
      removed: selected.label === "duplicate" ? [selected.sentence.id] : [],
      applied,
    }],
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

export function assess(state: LoopState, stage: "beforeCleanup" | "afterCleanup" = "afterCleanup"): Assessment {
  const a = stage === "beforeCleanup" ? state.aBeforeCleanup ?? state.a : state.a;
  const target = [
    ...new Set(
      [...state.world.initialA, ...state.world.initialB]
        .flatMap((sentence) => sentence.atoms)
        .filter((atom) => atom.startsWith("f")),
    ),
  ].sort();
  const covered = [...new Set(a.flatMap((sentence) => sentence.atoms).filter((atom) => atom.startsWith("f")))].sort();
  const coveredSet = new Set(covered);
  const infectIn = [...new Set(a.flatMap((sentence) => sentence.atoms).filter((atom) => atom.startsWith("x")))].sort();
  const missing = target.filter((atom) => !coveredSet.has(atom));
  const redundant = a
    .filter((sentence) =>
      a.some((other) => other.id !== sentence.id && subset(sentence.atoms, other.atoms)),
    )
    .map((sentence) => sentence.id);
  const leftover = state.b.map((sentence) => sentence.id);
  return {
    target,
    covered,
    missing,
    infectIn,
    redundant,
    leftover,
    success: state.done && (state.stopReason === "empty-b" || state.stopReason === "reject") &&
      missing.length === 0 && infectIn.length === 0 && redundant.length === 0,
    iterations: state.log.length,
    comparisons: state.comparisons,
  };
}

export async function benchmark(
  params: Params,
  onProgress?: (completed: number) => void,
): Promise<BenchmarkRow> {
  const snapshot = { ...params };
  const total = {
    comparisons: 0, iterations: 0, successes: 0,
    successesBeforeCleanup: 0, redundantBeforeCleanup: 0, redundantAfterCleanup: 0,
  };
  const runs = 100;
  for (let seed = 1; seed <= runs; seed += 1) {
    const finished = run(start(generate({ ...snapshot, seed })));
    const before = assess(finished, "beforeCleanup");
    const result = assess(finished);
    total.comparisons += result.comparisons;
    total.iterations += result.iterations;
    total.successes += Number(result.success);
    total.successesBeforeCleanup += Number(before.success);
    total.redundantBeforeCleanup += before.redundant.length;
    total.redundantAfterCleanup += result.redundant.length;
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
  };
}

export function showAtoms(atoms: string[]): string {
  return atoms.length === 0 ? "∅" : atoms.join("+");
}
