import assert from "node:assert/strict";
import test from "node:test";
import {
  PLAY_DEFAULTS,
  assessPlay,
  createPlayEngine,
  drawCount,
  generatePlay,
  labelSimilarity,
  nextArticleId,
  rescorePlay,
  runBenchmark,
  scoreFacts,
  windowsOf,
} from "../src/playgroundModel.ts";

test("windows stay inside one article and a short article is a single window", () => {
  assert.deepEqual(windowsOf(["AF1", "AF2", "AF3", "AF4"], 3), [
    ["AF1", "AF2", "AF3"],
    ["AF2", "AF3", "AF4"],
  ]);
  assert.deepEqual(windowsOf(["XF1", "XF2", "XF3", "XF4", "XF5"], 10), [
    ["XF1", "XF2", "XF3", "XF4", "XF5"],
  ]);
});

test("fixed n is capped by window size minus one", () => {
  assert.equal(drawCount(10, 10, false, 3, () => 0), 3);
  assert.equal(drawCount(10, 10, false, 40, () => 0), 9);
  assert.equal(drawCount(10, 10, true, 3, () => 0), 2);
  assert.equal(drawCount(10, 10, true, 3, () => 0.999), 9);
});

test("best match keeps a shared fact above the cartesian mean", () => {
  const rows = ["AF1", "AF2", "AF3"];
  const columns = ["AF2", "BF4", "BF5"];
  const similarity = (row, column) => (row === "AF2" && column === "AF2" ? 1 : 0.25);
  const mean = scoreFacts(rows, columns, similarity, "pairs");
  const best = scoreFacts(rows, columns, similarity, "best");
  assert.ok(Math.abs(mean - (1 + 8 * 0.25) / 9) < 1e-9);
  assert.ok(Math.abs(best - (1 + 0.25 + 0.25) / 3) < 1e-9);
  assert.equal(labelSimilarity(mean, PLAY_DEFAULTS), "A");
  assert.equal(labelSimilarity(best, PLAY_DEFAULTS), "F");
});

test("best-match lets one source fact cover every incoming fact, assignment and pairs do not", () => {
  const rows = ["AF1", "AF2", "AF3"];
  const columns = ["BF1", "BF2", "BF3"];
  const similarity = (row, column) => (row === "AF1" ? 1 : 0);
  assert.equal(scoreFacts(rows, columns, similarity, "best"), 1);
  assert.equal(labelSimilarity(1, PLAY_DEFAULTS), "D");
  assert.ok(Math.abs(scoreFacts(rows, columns, similarity, "pairs") - 1 / 3) < 1e-9);
  assert.ok(Math.abs(scoreFacts(rows, columns, similarity, "match") - 1 / 3) < 1e-9);
  assert.equal(labelSimilarity(1 / 3, PLAY_DEFAULTS), "A");
});

test("assignment keeps the best permutation instead of diluting it with every pair", () => {
  const rows = ["AF1", "AF2"];
  const columns = ["BF1", "BF2"];
  const similarity = (row, column) => (row === "AF1" && column === "BF1") || (row === "AF2" && column === "BF2") ? 1 : 0;
  assert.ok(Math.abs(scoreFacts(rows, columns, similarity, "pairs") - 0.5) < 1e-9);
  assert.ok(Math.abs(scoreFacts(rows, columns, similarity, "match") - 1) < 1e-9);
  const negative = (row, column) => (row === "AF2" && column === "BF2" ? -0.5 : -1);
  assert.ok(Math.abs(scoreFacts(rows, columns, negative, "match") - (-1.5 / 2)) < 1e-9);
  assert.ok(Math.abs(scoreFacts(["AF1", "AF2"], ["BF1"], (row) => (row === "AF1" ? -1 : -0.5), "match") - (-0.5 / 2)) < 1e-9);
});

test("rescore keeps the sentences and rebuilds the matrix for the new mode", () => {
  let step = 0;
  const world = generatePlay({ ...PLAY_DEFAULTS, scoreMode: "pairs", randomN: false, factsPerSentence: 3 }, () => {
    step += 1;
    return (step % 7) / 7;
  });
  const again = rescorePlay(world, "pairs");
  assert.deepEqual(again.sentenceMatrix, world.sentenceMatrix);
  assert.deepEqual(again.rowSentences.map((sentence) => sentence.text), world.rowSentences.map((sentence) => sentence.text));
  const best = rescorePlay(world, "best");
  assert.equal(best.scoreMode, "best");
  assert.equal(best.settings.scoreMode, "best");
  assert.notDeepEqual(best.sentenceMatrix, world.sentenceMatrix);
});

test("decision bands follow the document, and the shared endpoint belongs to the earlier class", () => {
  assert.equal(labelSimilarity(1, PLAY_DEFAULTS), "D");
  assert.equal(labelSimilarity(0.9, PLAY_DEFAULTS), "D");
  assert.equal(labelSimilarity(0.89, PLAY_DEFAULTS), "F");
  assert.equal(labelSimilarity(0.5, PLAY_DEFAULTS), "F");
  assert.equal(labelSimilarity(0.49, PLAY_DEFAULTS), "A");
  assert.equal(labelSimilarity(0.1, PLAY_DEFAULTS), "A");
  assert.equal(labelSimilarity(0.09, PLAY_DEFAULTS), "R");
  assert.equal(labelSimilarity(-1, PLAY_DEFAULTS), "R");
});

test("generation keeps every sentence inside one article and still emits noise", () => {
  const world = generatePlay({ ...PLAY_DEFAULTS, randomN: false, factsPerSentence: 3 }, () => 0.5);
  for (const sentence of [...world.rowSentences, ...world.columnSentences]) {
    assert.equal(new Set(sentence.facts.map((fact) => fact.article)).size, 1);
    assert.equal(sentence.facts.length, 3);
  }
  assert.ok(world.columnSentences.some((sentence) => sentence.article === "X"));
  assert.ok(world.columnSentences.every((sentence) => sentence.article !== "A"));
  assert.ok(world.rowSentences.every((sentence) => sentence.article === "A"));
  assert.equal(world.sourceFacts.length, 20);
  assert.equal(world.otherFacts.filter((fact) => fact.article === "X").length, 5);
  assert.ok(world.factMatrix[0].at(-1) <= 0);
  assert.ok(world.factMatrix[0][0] >= 0);
});

test("injection copies A into other articles and keeps those sentences off the Y axis", () => {
  const world = generatePlay({
    ...PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 4, simFrom: 1, simTo: 0, inject: 1 },
      { id: "B", facts: 4, simFrom: 1, simTo: 0, inject: 0 },
    ],
    noiseFacts: 2,
    noiseInject: 1,
    window: 4,
    randomN: false,
    factsPerSentence: 2,
  }, () => 0);
  const columnFacts = world.columnSentences.flatMap((sentence) => sentence.facts.map((fact) => fact.id));
  assert.ok(columnFacts.some((id) => id.startsWith("AF")));
  assert.ok(world.rowSentences.flatMap((sentence) => sentence.facts).some((fact) => fact.id.startsWith("XF")));
  assert.ok(world.columnSentences.every((sentence) => sentence.article !== "A"));
});

test("finished document keeps fused facts, drops noise, and has no copied or nested sentence", () => {
  const settings = {
    ...PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 4, simFrom: 0.6, simTo: 0.6, inject: 0 },
      { id: "B", facts: 4, simFrom: 0.6, simTo: 0.6, inject: 0 },
    ],
    noiseFacts: 2,
    noiseFrom: -1,
    noiseTo: -1,
    noiseInject: 0,
    window: 4,
    randomN: false,
    factsPerSentence: 2,
    scoreMode: "pairs",
  };
  const clean = assessPlay(generatePlay(settings, () => 0.5));
  assert.equal(clean.missing.length, 0);
  assert.ok(clean.kept.length > 0);
  assert.deepEqual(clean.noise, []);
  assert.deepEqual(clean.copied, []);
  assert.deepEqual(clean.redundant, []);
  assert.equal(clean.success, true);

  const dirty = assessPlay(generatePlay({
    ...settings,
    noiseFrom: 0.6,
    noiseTo: 0.6,
  }, () => 0.5));
  assert.ok(dirty.noise.length > 0);
  assert.equal(dirty.success, false);
});

test("add inserts the incoming sentence directly after the source sentence it matched", () => {
  const world = generatePlay({
    ...PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 6, simFrom: 0.4, simTo: 0.4, inject: 0 },
      { id: "B", facts: 6, simFrom: 0.4, simTo: 0.4, inject: 0 },
    ],
    noiseFacts: 2,
    noiseFrom: -1,
    noiseTo: -1,
    window: 4,
    randomN: false,
    factsPerSentence: 2,
    scoreMode: "pairs",
    duplicateFrom: 0.99,
    duplicateTo: 1,
    fusionFrom: 0.9,
    fusionTo: 0.98,
    addFrom: 0,
    addTo: 0.89,
    rejectFrom: -1,
    rejectTo: -0.01,
  }, () => 0.5);
  const engine = createPlayEngine(world);
  let view = engine.snapshot();
  let adds = 0;
  while (!view.done) {
    view = engine.step();
    const operation = view.log.at(-1);
    if (operation?.label !== "A" || !operation.target) continue;
    const ids = view.source.map((sentence) => sentence.id);
    assert.equal(ids[ids.indexOf(operation.target) + 1], operation.id);
    adds += 1;
  }
  assert.ok(adds > 1);
});

test("counted injection copies a fixed number of facts both ways", () => {
  const world = generatePlay({
    ...PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 4, simFrom: 1, simTo: 0, inject: 0 },
      { id: "B", facts: 4, simFrom: 1, simTo: 0, inject: 0 },
    ],
    noiseFacts: 3,
    noiseFrom: -1,
    noiseTo: -1,
    noiseInject: 1,
    window: 20,
    randomN: false,
    factsPerSentence: 12,
  }, () => 0.2, { directed: { aToB: 3, bToA: 1 } });
  const fromA = world.rowSentences.flatMap((sentence) => sentence.facts.map((fact) => fact.id));
  const fromB = world.columnSentences.filter((sentence) => sentence.article === "B")
    .flatMap((sentence) => sentence.facts.map((fact) => fact.id));
  const fromX = world.columnSentences.filter((sentence) => sentence.article === "X")
    .flatMap((sentence) => sentence.facts.map((fact) => fact.id));
  assert.equal(fromA.filter((id) => id.startsWith("B")).length, 1);
  assert.equal(fromB.filter((id) => id.startsWith("A")).length, 3);
  assert.equal(fromX.filter((id) => !id.startsWith("X")).length, 0);
});

test("benchmark averages the chosen metric over reproducible runs", () => {
  const report = runBenchmark({
    ...PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 4, simFrom: 0.6, simTo: 0.6, inject: 0 },
      { id: "B", facts: 4, simFrom: 0.6, simTo: 0.6, inject: 0 },
    ],
    noiseFacts: 2,
    noiseFrom: -1,
    noiseTo: -1,
    noiseInject: 0,
    window: 4,
    randomN: false,
    factsPerSentence: 2,
    scoreMode: "pairs",
  }, { runs: 4, metric: "noise", directed: null });
  assert.equal(report.runs, 4);
  assert.equal(report.examples.length, 4);
  assert.equal(report.chosen.length, 4);
  assert.equal(report.means.noise, 1);
  assert.equal(report.examples[0].scores.noise, 1);
  assert.ok(report.examples[0].document.length > 0);
  assert.ok(report.means.coverage > 0);
});

test("added articles skip the noise letter", () => {
  assert.equal(nextArticleId(["A", "B"]), "C");
  assert.equal(nextArticleId(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W"]), "Y");
});
