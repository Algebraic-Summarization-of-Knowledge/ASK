/** Ta sama budowa zbiorów co playground klas: zamiana 20%, potem 60/20/20 reszty B. */

export const DIVERSE_SWAP_PERCENT = 20;
export const DIVERSE_CLASS_MIX = { a: 60, negA: 20, b: 20 };

export type MixableSentence = {
  id: string;
  text: string;
  file?: string;
};

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function shuffleTake<T>(items: T[], count: number, rng: () => number): T[] {
  const copy = items.slice();
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    const item = copy[index];
    copy[index] = copy[swap];
    copy[swap] = item;
  }
  return copy.slice(0, Math.max(0, Math.min(Math.round(count), copy.length)));
}

function cycleItems<T>(items: T[], count: number): T[] {
  if (count <= 0 || items.length === 0) return [];
  return Array.from({ length: count }, (_, index) => items[index % items.length]);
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

function cloneSentence<T extends MixableSentence>(sentence: T, copyIndex: number): T {
  if (copyIndex === 0) return { ...sentence };
  return { ...sentence, id: `${sentence.id}#m${copyIndex}` };
}

/**
 * Źródło = klasa A, pozostałe artykuły tematu = klasa B, artykuł innego tematu = −A.
 * Najpierw 20% zdań A zamieniamy z tyloma zdaniami B.
 * Potem 100% pozostałych zdań B: 60% z reszty A, 20% z −A, 20% z reszty B.
 * Gdy nie ma −A, wagi 60/20/20 zostają, a puste miejsca −A nie dokładają zdań.
 * Playground klas nie pozwala wyłączyć −A (minimum 1 zdanie albo fakt), ale ta sama funkcja cycle przy pustej puli nic nie zwraca.
 */
export function mixDiverseSequences<T extends MixableSentence>(
  poolA: T[],
  poolB: T[],
  poolX: T[],
  rng: () => number,
  swapPercent = DIVERSE_SWAP_PERCENT,
  classMix = DIVERSE_CLASS_MIX,
): { sourceA: T[]; mixedB: T[] } {
  const swapCount = Math.min(
    poolA.length,
    poolB.length,
    Math.round(poolA.length * clamp(swapPercent, 0, 100) / 100),
  );
  const pickedA = shuffleTake(poolA, swapCount, rng);
  const pickedB = shuffleTake(poolB, swapCount, rng);
  const partner = new Map(pickedA.map((sentence, index) => [sentence.id, pickedB[index]]));
  const swappedB = new Set(pickedB.map((sentence) => sentence.id));
  const sourceA = poolA.map((sentence) => partner.get(sentence.id) ?? sentence);
  const stayedA = poolA.filter((sentence) => !partner.has(sentence.id));
  const stayedB = poolB.filter((sentence) => !swappedB.has(sentence.id));
  const [aSlots, xSlots, bSlots] = allocateSlots(stayedB.length, [
    classMix.a,
    classMix.negA,
    classMix.b,
  ]);
  const used = new Set(sourceA.map((sentence) => sentence.id));
  const copies = new Map<string, number>();
  const take = (sentence: T): T => {
    let seen = copies.get(sentence.id) ?? 0;
    if (seen === 0 && used.has(sentence.id)) seen = 1;
    copies.set(sentence.id, seen + 1);
    const cloned = cloneSentence(sentence, seen);
    used.add(cloned.id);
    return cloned;
  };
  const mixedB = [
    ...pickedA,
    ...cycleItems(stayedA, aSlots),
    ...cycleItems(poolX, xSlots),
    ...cycleItems(stayedB, bSlots),
  ].map(take);
  return {
    sourceA: sourceA.map((sentence) => ({ ...sentence })),
    mixedB,
  };
}

export function mixRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
