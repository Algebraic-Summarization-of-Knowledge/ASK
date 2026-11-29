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
  theta: number;
  deleteCeiling: number;
  k: number;
  m: number;
  coverAll: boolean;
};

export type Label = "duplicate" | "new" | "fusion" | "delete";

export type Match = { id: string; sim: number; subset: boolean; overlap: boolean };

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
  removed: string[];
  deleted: string[];
  applied: Applied[];
  pending: number;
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
  rng: () => number;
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
  m: number;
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
  infectSim: 0.08,
  theta: 0.5,
  deleteCeiling: 0.2,
  k: 0,
  m: 0.1,
  coverAll: true,
};

export function bandsOverlap(params: Params): boolean {
  return params.infectSim >= params.deleteCeiling || params.deleteCeiling > params.onMin;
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
  const sentenceMax = Math.max(1, Math.round(params.sentenceMax));
  const onMin = clamp(params.onMin, 0, 1);
  const onMax = clamp(Math.max(params.onMax, onMin), 0, 1);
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
    infectSim: clamp(params.infectSim, 0, 1),
    theta: clamp(params.theta, 0, 1),
    deleteCeiling: clamp(params.deleteCeiling, 0, 1),
    k: Math.max(0, Math.round(params.k)),
    m: clamp(params.m, 0.01, 1),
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

function overlaps(left: string[], right: string[]): boolean {
  const have = new Set(right);
  return left.some((atom) => have.has(atom));
}

function similarity(matrix: number[][], index: Map<string, number>, left: string[], right: string[]): number {
  if (left.length === 0 || right.length === 0) return 0;
  let total = 0;
  for (const a of left) {
    for (const b of right) total += matrix[index.get(a)!][index.get(b)!];
  }
  return total / (left.length * right.length);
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

function matchesOf(world: World, sentence: Sentence, doc: Sentence[]): Match[] {
  const index = indexOf(world.atoms);
  const ranked = doc
    .map((other) => ({
      id: other.id,
      sim: similarity(world.matrix, index, sentence.atoms, other.atoms),
      subset: subset(sentence.atoms, other.atoms),
      overlap: overlaps(sentence.atoms, other.atoms),
    }))
    .sort((a, b) => b.sim - a.sim || a.id.localeCompare(b.id));
  const k = world.params.k > 0 ? world.params.k : ranked.length;
  return ranked.slice(0, k);
}

function factsOf(id: string, doc: Sentence[]): string {
  return showAtoms(doc.find((sentence) => sentence.id === id)?.atoms ?? []);
}

export function decide(world: World, sentence: Sentence, doc: Sentence[]): Decision {
  const matches = matchesOf(world, sentence, doc);
  const best = matches[0];
  const own = showAtoms(sentence.atoms);
  if (!best) {
    const infect = sentence.atoms.every((atom) => atom.startsWith("x"));
    return infect
      ? { sentence, label: "delete", sim: 0, target: null, action: "Zostaje poza dokumentem", because: "Nie ma jeszcze żadnego zdania w A, a to jest fakt spoza kraty." }
      : { sentence, label: "new", sim: 0, target: null, action: "Dodać jako nowe zdanie", because: "A jest puste, więc te fakty nie mają się do czego dokleić." };
  }
  const held = matches.find((match) => match.subset);
  if (held) {
    const same = factsOf(held.id, doc) === own;
    return {
      sentence,
      label: "duplicate",
      sim: best.sim,
      target: best.id,
      action: "Już jest w A",
      because: same
        ? `To samo zestawienie faktów co ${held.id}.`
        : `Wszystkie te fakty są już w ${held.id} (${factsOf(held.id, doc)}).`,
    };
  }
  if (best.sim < world.params.deleteCeiling) {
    return {
      sentence,
      label: "delete",
      sim: best.sim,
      target: best.id,
      action: "Zostaje poza dokumentem",
      because: `Najbliższe zdanie to ${best.id}, a podobieństwo ${best.sim.toFixed(2)} jest poniżej progu ${world.params.deleteCeiling.toFixed(2)}.`,
    };
  }
  if (best.overlap) {
    return {
      sentence,
      label: "fusion",
      sim: best.sim,
      target: best.id,
      action: `Dokleić do ${best.id}`,
      because: `Część faktów jest już w ${best.id} (${factsOf(best.id, doc)}). Reszta dojdzie do tego zdania.`,
    };
  }
  if (best.sim >= world.params.theta) {
    return {
      sentence,
      label: "new",
      sim: best.sim,
      target: best.id,
      action: "Dodać jako nowe zdanie",
      because: `Nie dzieli faktów z żadnym zdaniem A. Najbliższe jest ${best.id}, podobieństwo ${best.sim.toFixed(2)} jest od progu ${world.params.theta.toFixed(2)} w górę.`,
    };
  }
  return {
    sentence,
    label: "fusion",
    sim: best.sim,
    target: best.id,
    action: `Skleić z ${best.id}`,
    because: `Nie dzieli faktów z ${best.id} (${factsOf(best.id, doc)}), a podobieństwo ${best.sim.toFixed(2)} jest poniżej progu ${world.params.theta.toFixed(2)}.`,
  };
}

export function decisions(world: World, docA: Sentence[], docB: Sentence[]): Decision[] {
  return docB.map((sentence) => decide(world, sentence, docA));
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

export function start(world: World, m = world.params.m): LoopState {
  return {
    world: { ...world, params: { ...world.params, m } },
    a: world.initialA.map((sentence) => ({ ...sentence, atoms: [...sentence.atoms] })),
    aBeforeCleanup: null,
    b: world.initialB.map((sentence) => ({ ...sentence, atoms: [...sentence.atoms] })),
    iteration: 0,
    comparisons: 0,
    done: false,
    log: [],
    rng: mulberry32(world.params.seed + 1009),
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

export function step(state: LoopState): LoopState {
  if (state.done) return state;

  const comparisons = state.comparisons + state.b.length * state.a.length;

  const labeled = decisions(state.world, state.a, state.b);
  const removed = labeled.filter((item) => item.label === "duplicate").map((item) => item.sentence.id);
  const deleted = labeled.filter((item) => item.label === "delete").map((item) => item.sentence.id);
  const dropped = new Set([...removed, ...deleted]);
  const pending = labeled.filter((item) => item.label === "new" || item.label === "fusion");
  if (pending.length === 0) {
    const cleaned = postprocess(state.a);
    return {
      ...state,
      a: cleaned,
      aBeforeCleanup: state.a,
      b: state.b.filter((sentence) => !dropped.has(sentence.id)),
      done: true,
      iteration: state.iteration + 1,
      comparisons,
      log: [...state.log, { removed, deleted, applied: [], pending: 0 }],
    };
  }
  const count = Math.max(1, Math.round(state.world.params.m * pending.length));
  const picked = pick(state.rng, pending, count);
  const pickedIds = new Set(picked.map((item) => item.sentence.id));
  const a = state.a.map((sentence) => ({ ...sentence, atoms: [...sentence.atoms] }));
  const applied: Applied[] = [];
  for (const item of picked) {
    if (item.label === "new" || item.target === null) {
      a.push({ id: item.sentence.id, atoms: [...item.sentence.atoms] });
      applied.push({ label: "new", sentence: item.sentence.id, atoms: [...item.sentence.atoms], target: null });
      continue;
    }
    const target = a.find((sentence) => sentence.id === item.target);
    if (!target) {
      a.push({ id: item.sentence.id, atoms: [...item.sentence.atoms] });
      applied.push({ label: "new", sentence: item.sentence.id, atoms: [...item.sentence.atoms], target: null });
      continue;
    }
    target.atoms = union(target.atoms, item.sentence.atoms);
    applied.push({
      label: "fusion",
      sentence: item.sentence.id,
      atoms: [...item.sentence.atoms],
      target: target.id,
    });
  }
  return {
    ...state,
    comparisons,
    a,
    b: state.b.filter((sentence) => !dropped.has(sentence.id) && !pickedIds.has(sentence.id)),
    iteration: state.iteration + 1,
    log: [...state.log, { removed, deleted, applied, pending: pending.length }],
  };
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
    success: state.done && missing.length === 0 && infectIn.length === 0 && redundant.length === 0,
    iterations: state.log.length,
    comparisons: state.comparisons,
  };
}

export function sweepM(world: World, fractions: number[]): { m: number; assessment: Assessment }[] {
  return fractions.map((m) => {
    const finished = run(start(world, m));
    return { m, assessment: assess(finished) };
  });
}

export async function benchmarkM(
  params: Params,
  fractions: number[],
  onProgress?: (completed: number) => void,
): Promise<BenchmarkRow[]> {
  const snapshot = { ...params };
  const totals = fractions.map((m) => ({
    m, comparisons: 0, iterations: 0, successes: 0,
    successesBeforeCleanup: 0, redundantBeforeCleanup: 0, redundantAfterCleanup: 0,
  }));
  const runs = 100;

  for (let seed = 1; seed <= runs; seed += 1) {
    // Każde M dostaje ten sam świat i zaczyna od jego stanu początkowego.
    const world = generate({ ...snapshot, seed });
    for (const total of totals) {
      const finished = run(start(world, total.m));
      const before = assess(finished, "beforeCleanup");
      const result = assess(finished);
      total.comparisons += result.comparisons;
      total.iterations += result.iterations;
      total.successes += Number(result.success);
      total.successesBeforeCleanup += Number(before.success);
      total.redundantBeforeCleanup += before.redundant.length;
      total.redundantAfterCleanup += result.redundant.length;
    }
    onProgress?.(seed);
    // Pozwól przeglądarce wyświetlić postęp pomiędzy losowaniami.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  return totals.map((total) => ({
    m: total.m,
    runs,
    meanComparisons: total.comparisons / runs,
    meanIterations: total.iterations / runs,
    successPercent: (total.successes / runs) * 100,
    successBeforeCleanupPercent: (total.successesBeforeCleanup / runs) * 100,
    meanRedundantBeforeCleanup: total.redundantBeforeCleanup / runs,
    meanRedundantAfterCleanup: total.redundantAfterCleanup / runs,
  }));
}

export function showAtoms(atoms: string[]): string {
  return atoms.length === 0 ? "∅" : atoms.join("+");
}
