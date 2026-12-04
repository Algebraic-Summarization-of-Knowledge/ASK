import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULTS, assess, decisionFromSimilarity, generate, run, selectPair, start, step, benchmark } from "../src/loop.ts";

const sentence = (id, ...atoms) => ({ id, atoms });
function world(a, b, matrix, params = {}) {
  return {
    params: { ...DEFAULTS, ...params },
    atoms: matrix.map((_, i) => ({ id: `f${i + 1}`, kind: "fact" })),
    matrix, initialA: a, initialB: b,
  };
}

test("global maximum wins even when it is not the first B; only one item is consumed", () => {
  const w = world([sentence("A1", "f1"), sentence("A2", "f2")],
    [sentence("B1", "f3"), sentence("B2", "f2")],
    [[1, .2, .4], [.2, 1, .3], [.4, .3, 1]]);
  const before = start(w);
  const snapshot = structuredClone(before);
  const after = step(before);
  assert.equal(after.log[0].selected.target, "A2");
  assert.equal(after.log[0].selected.sentence.id, "B2");
  assert.equal(after.log[0].selected.label, "duplicate");
  assert.deepEqual(after.b.map(s => s.id), ["B1"]);
  assert.equal(after.comparisons, 4);
  assert.deepEqual(before, snapshot);
});

test("ties are resolved by A ID then B ID regardless of input order", () => {
  const w = world([sentence("A2", "f1"), sentence("A1", "f1")],
    [sentence("B2", "f1"), sentence("B1", "f1")], [[1]]);
  for (const a of [w.initialA, [...w.initialA].reverse()]) {
    for (const b of [w.initialB, [...w.initialB].reverse()]) {
      const selected = selectPair(w, a, b);
      assert.equal(selected.target, "A1");
      assert.equal(selected.sentence.id, "B1");
    }
  }
});

test("high similarity means D even for disjoint atoms", () => {
  const w = world([sentence("A1", "f1", "f2"), sentence("A2", "f3")],
    [sentence("B1", "f1")], [[1, 0, .9], [0, 1, 0], [.9, 0, 1]]);
  const selected = selectPair(w, w.initialA, w.initialB);
  assert.equal(selected.target, "A2");
  assert.equal(selected.label, "duplicate");
});

test("fusion changes the next maximum; similarities are recomputed", () => {
  const w = world([sentence("A1", "f1"), sentence("A2", "f3")],
    [sentence("B1", "f1", "f2"), sentence("B2", "f2"), sentence("B3", "f4")],
    [[1, .2, 0, 0], [.2, 1, .4, 0], [0, .4, 1, .5], [0, 0, .5, 1]]);
  const initial = start(w);
  const afterFusion = step(initial);
  assert.equal(afterFusion.log[0].selected.sentence.id, "B1");
  assert.equal(afterFusion.log[0].selected.label, "fusion");
  assert.deepEqual(afterFusion.a[0].atoms, ["f1", "f2"]);
  const next = step(afterFusion);
  assert.equal(next.log[1].selected.sentence.id, "B2");
  assert.equal(next.log[1].selected.target, "A1");
  assert.equal(next.log[1].selected.label, "fusion");
  assert.equal(next.comparisons, 10);
  assert.deepEqual(step(afterFusion), next);
});

test("R stops the entire loop, preserves B and performs final cleanup", () => {
  const w = world([sentence("A1", "f1"), sentence("A2", "f1")],
    [sentence("B1", "f2"), sentence("B2", "f2")], [[1, -.5], [-.5, 1]]);
  const initial = start(w);
  const snapshot = structuredClone(initial);
  const last = step(initial);
  assert.equal(last.log[0].selected.label, "reject");
  assert.equal(last.done, true);
  assert.equal(last.stopReason, "reject");
  assert.deepEqual(last.b, initial.b);
  assert.deepEqual(last.log[0].removed, []);
  assert.deepEqual(last.log[0].applied, []);
  assert.equal(last.aBeforeCleanup.length, 2);
  assert.equal(last.a.length, 1);
  assert.equal(last.iteration, 1);
  assert.equal(last.comparisons, 4);
  assert.equal(assess(last).success, false);
  assert.deepEqual(assess(last).missing, ["f2"]);
  assert.deepEqual(initial, snapshot);
  assert.equal(step(last), last);
  assert.equal(run(last), last);
});

test("R can succeed with only noise remaining in B", () => {
  const w = world([sentence("A1", "f1")],
    [sentence("B1", "f1"), sentence("B2", "x1")], [[1, -.5], [-.5, 1]]);
  w.atoms[1] = { id: "x1", kind: "infect" };
  const last = run(start(w));
  assert.equal(last.stopReason, "reject");
  assert.deepEqual(last.log.map(t => t.selected.label), ["duplicate", "reject"]);
  assert.deepEqual(last.b, [sentence("B2", "x1")]);
  assert.equal(assess(last).success, true);
  assert.deepEqual(assess(last).infectIn, []);
  assert.deepEqual(assess(last).leftover, ["B2"]);
});

test("R uses a strict threshold; equality continues processing", () => {
  const w = world([sentence("A1", "f1")], [sentence("B1", "f2")],
    [[1, -.25], [-.25, 1]]);
  const last = step(start(w));
  assert.equal(last.log[0].selected.label, "new");
  assert.equal(last.stopReason, "empty-b");
  assert.equal(last.b.length, 0);
  assert.deepEqual(last.a.map(s => s.id), ["A1", "B1"]);
});

test("decision intervals cover endpoints and both sides of each boundary", () => {
  for (const [sim, expected] of [
    [-1, "reject"], [-.250001, "reject"], [-.25, "new"], [-.249999, "new"],
    [0, "new"], [.249999, "new"], [.25, "fusion"], [.250001, "fusion"],
    [.749999, "fusion"], [.75, "duplicate"], [.750001, "duplicate"], [1, "duplicate"],
  ]) {
    assert.equal(decisionFromSimilarity(sim), expected, `R(a,b) = ${sim}`);
  }
  for (const invalid of [-1.01, 1.01, NaN, Infinity, -Infinity]) {
    assert.throws(() => decisionFromSimilarity(invalid), RangeError);
  }
});

test("a subset is not automatically D and shared atoms are not automatically F", () => {
  const subsetWorld = world([sentence("A1", "f1", "f2")], [sentence("B1", "f1")],
    [[1, 0], [0, 1]]);
  assert.equal(selectPair(subsetWorld, subsetWorld.initialA, subsetWorld.initialB).label, "fusion");
  const overlapWorld = world([sentence("A1", "f1", "f2")], [sentence("B1", "f1", "f3")],
    [[1, -.2, -.2], [-.2, 1, -.2], [-.2, -.2, 1]]);
  assert.equal(selectPair(overlapWorld, overlapWorld.initialA, overlapWorld.initialB).label, "new");
});

test("generation preserves negative similarities and clamps only outside [-1, 1]", () => {
  const w = generate({ ...DEFAULTS, facts: 2, infects: 1, onMin: -.8, onMax: -.4, infectSim: -.9 });
  assert.ok(w.matrix[0][1] >= -.8 && w.matrix[0][1] <= -.4);
  assert.equal(w.matrix[0][2], -.9);
  assert.equal(w.matrix[2][0], -.9);
  assert.equal(w.matrix[0][0], 1);
  const clamped = generate({ ...DEFAULTS, onMin: -2, onMax: 2, infectSim: -2 });
  assert.equal(clamped.params.onMin, -1);
  assert.equal(clamped.params.onMax, 1);
  assert.equal(clamped.params.infectSim, -1);
});

test("empty documents stop without inventing a pair or consuming B", () => {
  const w = world([], [sentence("B1", "f1")], [[1]]);
  const stopped = step(start(w));
  assert.equal(stopped.stopReason, "empty-a");
  assert.deepEqual(stopped.b, w.initialB);
  assert.equal(stopped.iteration, 0);
  assert.equal(selectPair(w, [], w.initialB), null);
  const empty = step(start({ ...w, initialB: [] }));
  assert.equal(empty.stopReason, "empty-b");
  assert.equal(empty.comparisons, 0);
});

test("generated worlds have reproducible runs; only the R step leaves B intact", () => {
  const w = generate(DEFAULTS);
  const snapshot = structuredClone(w);
  const first = run(start(w));
  assert.deepEqual(run(start(w)), first);
  assert.deepEqual(w, snapshot);
  assert.equal(first.done, true);
  const consumed = first.log.filter(t => t.selected.label !== "reject").length;
  assert.equal(consumed + first.b.length, w.initialB.length);
  assert.equal(first.iteration, first.log.length);
  assert.ok(first.log.filter(t => t.selected.label === "reject").length <= 1);
  if (first.stopReason === "reject") {
    assert.equal(first.log.at(-1).selected.label, "reject");
    assert.ok(first.b.length > 0);
  } else {
    assert.equal(first.stopReason, "empty-b");
    assert.equal(first.b.length, 0);
  }
});

test("benchmark runs the deterministic algorithm on 100 input seeds", async () => {
  const progress = [];
  const result = await benchmark({ ...DEFAULTS, facts: 2, sentencesA: 1, sentencesB: 2 }, n => progress.push(n));
  assert.equal(result.runs, 100);
  assert.equal(progress.length, 100);
  assert.equal(progress.at(-1), 100);
  assert.ok(Number.isFinite(result.meanComparisons));
  assert.ok(result.successPercent >= 0 && result.successPercent <= 100);
});
