import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULTS, assess, decisionFromSimilarity, decisionThresholds, generate, run, selectPair, sentenceSimilarity, start, step, benchmark, evaluate, prototypeOffTopic, prototypeOneFact, algorithmById, trace, activeHeap } from "../src/loop.ts";

const sentence = (id, kind = "fact", carries = [id]) => ({ id, kind, text: id, carries });

function world(a, b, sims) {
  const sentences = [...a, ...b];
  const index = new Map(sentences.map((item, position) => [item.id, position]));
  const matrix = sentences.map(() => sentences.map(() => 0));
  for (let position = 0; position < sentences.length; position += 1) matrix[position][position] = 1;
  for (const [key, value] of Object.entries(sims)) {
    const [left, right] = key.split("|");
    const row = index.get(left);
    const col = index.get(right);
    matrix[row][col] = value;
    matrix[col][row] = value;
  }
  return { params: { ...DEFAULTS }, sentences, matrix, initialA: a, initialB: b };
}

test("global maximum wins even when it is not the first B; only one item is consumed", () => {
  const w = world(
    [sentence("A1"), sentence("A2")],
    [sentence("B1"), sentence("B2")],
    { "A2|B2": 0.9, "A1|B1": 0.2, "A2|B1": 0.4, "A1|B2": 0.3 },
  );
  const before = start(w);
  const snapshot = structuredClone(before);
  const after = step(before);
  assert.equal(after.log[0].selected.target, "A2");
  assert.equal(after.log[0].selected.sentence.id, "B2");
  assert.equal(after.log[0].selected.label, "duplicate");
  assert.equal(after.a.find((sentence) => sentence.id === "A2").text, "A2");
  assert.ok(after.a.find((sentence) => sentence.id === "A2").carries.includes("B2"));
  assert.deepEqual(after.b.map(s => s.id), ["B1"]);
  assert.equal(after.comparisons, 4);
  assert.deepEqual(before, snapshot);
});

test("ties are resolved by A ID then B ID regardless of input order", () => {
  const w = world(
    [sentence("A2"), sentence("A1")],
    [sentence("B2"), sentence("B1")],
    { "A1|B1": 1, "A1|B2": 1, "A2|B1": 1, "A2|B2": 1 },
  );
  for (const a of [w.initialA, [...w.initialA].reverse()]) {
    for (const b of [w.initialB, [...w.initialB].reverse()]) {
      const selected = selectPair(w, a, b);
      assert.equal(selected.target, "A1");
      assert.equal(selected.sentence.id, "B1");
    }
  }
});

test("the largest stored sentence similarity is chosen", () => {
  const w = world(
    [sentence("A1"), sentence("A2")],
    [sentence("B1")],
    { "A1|B1": 0.2, "A2|B1": 0.9 },
  );
  const selected = selectPair(w, w.initialA, w.initialB);
  assert.equal(selected.target, "A2");
  assert.equal(selected.label, "duplicate");
});

test("fusion reevaluates only the merged source row", () => {
  const w = world(
    [sentence("A1"), sentence("A2")],
    [sentence("B1"), sentence("B2"), sentence("B3")],
    { "A1|B1": 0.45, "A2|B1": 0.2, "A1|B2": 0.4, "A2|B2": 0.1, "A1|B3": 0.05, "A2|B3": 0 },
  );
  const initial = start(w);
  const afterFusion = step(initial);
  assert.equal(afterFusion.log[0].selected.sentence.id, "B1");
  assert.equal(afterFusion.log[0].selected.label, "fusion");
  assert.ok(afterFusion.a[0].carries.includes("B1"));
  assert.equal(sentenceSimilarity(w, "A1", "B2"), 0.4);
  const freshB2 = sentenceSimilarity(w, "A1", "B2", afterFusion.matrix);
  const freshB3 = sentenceSimilarity(w, "A1", "B3", afterFusion.matrix);
  assert.notEqual(freshB2, 0.4);
  assert.ok(freshB2 >= w.params.onMin && freshB2 <= w.params.onMax);
  assert.ok(freshB3 >= w.params.onMin && freshB3 <= w.params.onMax);
  assert.equal(sentenceSimilarity(w, "A2", "B2", afterFusion.matrix), 0.1);
  assert.equal(sentenceSimilarity(w, "A2", "B3", afterFusion.matrix), 0);
  const fusedHeap = activeHeap(afterFusion);
  assert.equal(fusedHeap.length, afterFusion.a.length * afterFusion.b.length);
  assert.equal(fusedHeap.find((item) => item.a === "A2" && item.b === "B2").sim, 0.1);
  assert.equal(fusedHeap.find((item) => item.a === "A1" && item.b === "B2").sim, freshB2);
  const next = step(afterFusion);
  assert.equal(next.log[1].selected.target, "A1");
  assert.equal(next.log[1].selected.sim, Math.max(freshB2, freshB3));
  assert.deepEqual(step(afterFusion), next);
});

test("add reveals a row already stored between B sentences", () => {
  const w = world(
    [sentence("A1")],
    [sentence("B1"), sentence("B2")],
    { "A1|B1": -0.2, "A1|B2": -0.4, "B1|B2": 0.6 },
  );
  const afterAdd = step(start(w));
  assert.equal(afterAdd.log[0].selected.label, "new");
  assert.equal(afterAdd.comparisons, 3);
  const next = step(afterAdd);
  assert.equal(next.log[1].selected.target, "B1");
  assert.equal(next.log[1].selected.sentence.id, "B2");
  assert.equal(next.log[1].selected.sim, 0.6);
  assert.equal(next.comparisons, 3);
});

test("R stops the entire loop, preserves B and performs final cleanup", () => {
  const w = world(
    [sentence("A1", "fact", ["f1"]), sentence("A2", "fact", ["f1"])],
    [sentence("B1", "fact", ["f2"]), sentence("B2", "fact", ["f2"])],
    { "A1|B1": -0.95, "A1|B2": -0.95, "A2|B1": -0.95, "A2|B2": -0.95 },
  );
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

test("R can leave a sentence whose fact is already covered", () => {
  const leftover = sentence("B2", "fact", ["S1"]);
  const w = world(
    [sentence("A1", "fact", ["S1"])],
    [sentence("B1", "fact", ["S1"]), leftover],
    { "A1|B1": 1, "A1|B2": -0.95 },
  );
  const last = run(start(w));
  assert.equal(last.stopReason, "reject");
  assert.deepEqual(last.log.map(t => t.selected.label), ["duplicate", "reject"]);
  assert.deepEqual(last.b, [leftover]);
  assert.equal(assess(last).success, true);
  assert.deepEqual(assess(last).missing, []);
  assert.deepEqual(assess(last).leftover, ["B2"]);
});

test("R uses a strict threshold; equality continues processing", () => {
  const w = world([sentence("A1")], [sentence("B1")], { "A1|B1": -0.9 });
  const last = step(start(w));
  assert.equal(last.log[0].selected.label, "new");
  assert.equal(last.stopReason, "empty-b");
  assert.equal(last.b.length, 0);
  assert.deepEqual(last.a.map(s => s.id), ["A1", "B1"]);
});

test("decision intervals cover endpoints and both sides of each boundary", () => {
  for (const [sim, expected] of [
    [-1, "reject"], [-0.900001, "reject"], [-0.9, "new"], [-0.899999, "new"],
    [-0.000001, "new"], [0, "fusion"], [0.899999, "fusion"], [0.9, "duplicate"], [1, "duplicate"],
  ]) {
    assert.equal(decisionFromSimilarity(sim), expected, `R(a,b) = ${sim}`);
  }
  for (const invalid of [-1.01, 1.01, NaN, Infinity, -Infinity]) {
    assert.throws(() => decisionFromSimilarity(invalid), RangeError);
  }
});

test("decision ranges are settings, overlap prefers D then F then A, and swapped ends are ordered", () => {
  const loose = world([sentence("A1")], [sentence("B1")], { "A1|B1": 0.5 });
  loose.params = { ...loose.params, duplicateFrom: 0.4, duplicateTo: 1 };
  assert.equal(selectPair(loose, loose.initialA, loose.initialB).label, "duplicate");
  const gap = world([sentence("A1")], [sentence("B1")], { "A1|B1": 0.5 });
  gap.params = {
    ...gap.params,
    duplicateFrom: 0.8, duplicateTo: 1,
    fusionFrom: 0.6, fusionTo: 0.7,
    addFrom: -0.2, addTo: 0.2,
    rejectFrom: -1, rejectTo: -0.8,
  };
  assert.equal(selectPair(gap, gap.initialA, gap.initialB).label, "reject");
  const swapped = generate({ ...DEFAULTS, fusionFrom: 0.7, fusionTo: 0.2 });
  assert.deepEqual(decisionThresholds(swapped.params).fusion, { from: 0.2, to: 0.7 });
  assert.equal(swapped.params.fusionFrom, 0.2);
  assert.equal(swapped.params.fusionTo, 0.7);
});

test("the label follows the stored sentence similarity", () => {
  const fusion = world([sentence("A1")], [sentence("B1")], { "A1|B1": 0.25 });
  assert.equal(selectPair(fusion, fusion.initialA, fusion.initialB).label, "fusion");
  const added = world([sentence("A1")], [sentence("B1")], { "A1|B1": -0.25 });
  assert.equal(selectPair(added, added.initialA, added.initialB).label, "new");
});

test("generation preserves negative similarities and clamps only outside [-1, 1]", () => {
  const w = generate({ ...DEFAULTS, facts: 2, onMin: -0.8, onMax: -0.4 });
  assert.equal(w.sentences.length, 2);
  assert.ok(w.matrix[0][1] >= -0.8 && w.matrix[0][1] <= -0.4);
  assert.equal(w.matrix[1][0], w.matrix[0][1]);
  assert.equal(w.matrix[0][0], 1);
  const clamped = generate({ ...DEFAULTS, onMin: -2, onMax: 2 });
  assert.equal(clamped.params.onMin, -1);
  assert.equal(clamped.params.onMax, 1);
});

test("empty documents stop without inventing a pair or consuming B", () => {
  const w = world([], [sentence("B1")], {});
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

test("off-topic prototype keeps the source and rejects B", () => {
  const result = evaluate(prototypeOffTopic(), algorithmById("dfar"));
  assert.deepEqual(result.source.map(sentence => sentence.id), ["AS1", "AS2"]);
  assert.deepEqual(result.marks.map(mark => mark.mark), ["zostało", "zostało", "odrzucone", "odrzucone"]);
  assert.equal(result.score.reward, 0.5);
  assert.equal(result.score.value, 0.5);
  assert.equal(result.score.success, false);
});

test("one named fact enters, and leaving the source out scores half", () => {
  const taken = evaluate(prototypeOneFact(), algorithmById("dfar"));
  assert.deepEqual(taken.source.map(sentence => sentence.id), ["AS1", "BS1"]);
  assert.equal(taken.marks.find(mark => mark.id === "BS1").mark, "doszło");
  assert.equal(taken.marks.find(mark => mark.id === "BS2").mark, "odrzucone");
  assert.equal(taken.score.reward, 2 / 3);
  assert.equal(taken.score.value, 2 / 3);
  const left = evaluate(prototypeOneFact(), algorithmById("keep-source"));
  assert.deepEqual(left.source.map(sentence => sentence.id), ["AS1"]);
  assert.equal(left.score.reward, 1 / 3);
  assert.equal(left.score.value, 1 / 3);
  assert.equal(left.cells[0].stop, "kept");
  assert.equal(trace(prototypeOneFact(), algorithmById("keep-source")).films.length, 0);
});

test("the heap pops every duplicate before any fusion, across articles", () => {
  const source = [sentence("S1")];
  const second = [sentence("S2")];
  const third = [sentence("S3")];
  const world = {
    params: { ...DEFAULTS },
    sentences: [...source, ...second, ...third],
    matrix: [[1, 0.25, 0.9], [0.25, 1, 0], [0.9, 0, 1]],
    initialA: source,
    initialB: [...second, ...third],
    articles: [
      { id: "Źródło", sentences: source },
      { id: "Artykuł 2", sentences: second },
      { id: "Artykuł 3", sentences: third },
    ],
  };
  const filmed = trace(world, algorithmById("dfar"));
  const top = activeHeap(filmed.films[0].frames[0]);
  assert.deepEqual(top.map(item => item.b), ["S3", "S2"]);
  assert.deepEqual(filmed.evaluation.log.map(turn => [turn.selected.label, turn.selected.sentence.id]), [
    ["duplicate", "S3"],
    ["fusion", "S2"],
  ]);
  assert.equal(filmed.films.length, 1);
  assert.equal(filmed.evaluation.marks.find(mark => mark.id === "S1").mark, "scalone");
  assert.equal(filmed.evaluation.source.find((sentence) => sentence.id === "S1").text, "S1 + S2");
  assert.equal(filmed.evaluation.marks.find(mark => mark.id === "S3").text, "S3 (S1)");
  assert.equal(filmed.evaluation.marks.find(mark => mark.id === "S3").mark, "duplikat");
});

test("sentences outside the source are split across the other articles", () => {
  const world = generate({ ...DEFAULTS, facts: 4, sentencesA: 2, articles: 3 });
  assert.deepEqual(world.initialA.map((sentence) => sentence.id), ["AS1", "AS2"]);
  assert.deepEqual(world.articles.map((article) => article.id), ["A", "B", "C"]);
  const others = world.articles.slice(1);
  assert.equal(others.reduce((sum, article) => sum + article.sentences.length, 0), 2);
  assert.deepEqual(others.flatMap((article) => article.sentences.map((sentence) => sentence.id)).sort(), ["BS1", "CS1"]);
  assert.equal(world.sentences.length, 4);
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
