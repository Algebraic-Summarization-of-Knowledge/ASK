import assert from "node:assert/strict";
import test from "node:test";
import {
  CLASS_PLAY_DEFAULTS,
  SENTENCE_PLAY_DEFAULTS,
  PLAY_DEFAULTS,
  assessPlay,
  balanceClassMix,
  cohortExcess,
  createPlayEngine,
  drawCount,
  generatePlay,
  labelSimilarity,
  runClassExperiments,
  nextArticleId,
  rescorePlay,
  runBenchmark,
  scoreFacts,
  windowsOf,
} from "../src/playgroundModel.ts";
import { mixDiverseSequences, mixRng } from "../src/diverseMix.ts";

test("windows stay inside one article and a short article is a single window", () => {
  assert.deepEqual(windowsOf(["AF1", "AF2", "AF3", "AF4"], 3), [
    ["AF1", "AF2", "AF3"],
    ["AF2", "AF3", "AF4"],
  ]);
  assert.deepEqual(windowsOf(["XF1", "XF2", "XF3", "XF4", "XF5"], 10), [
    ["XF1", "XF2", "XF3", "XF4", "XF5"],
  ]);
  assert.deepEqual(windowsOf(["AF1", "AF2", "AF3", "AF4", "AF5", "AF6"], 3, 2), [
    ["AF1", "AF2", "AF3"],
    ["AF3", "AF4", "AF5"],
  ]);
});

test("window step skips starts and repetition can reuse one fact", () => {
  const repeated = generatePlay({
    ...PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 4, simFrom: 1, simTo: 0, inject: 0 },
      { id: "B", facts: 1, simFrom: 1, simTo: 0, inject: 0 },
    ],
    noiseFacts: 1,
    window: 4,
    windowStep: 1,
    repeatFacts: true,
    randomN: false,
    factsPerSentence: 3,
  }, () => 0);
  assert.equal(repeated.rowSentences[0].text, "AF1 + AF1 + AF1");

  const stepped = generatePlay({
    ...PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 6, simFrom: 1, simTo: 0, inject: 0 },
      { id: "B", facts: 1, simFrom: 1, simTo: 0, inject: 0 },
    ],
    noiseFacts: 1,
    window: 3,
    windowStep: 2,
    repeatFacts: false,
    randomN: false,
    factsPerSentence: 2,
  }, () => 0.5);
  assert.equal(stepped.rowSentences.length, 2);
  for (const sentence of stepped.rowSentences) {
    assert.equal(new Set(sentence.facts.map((fact) => fact.id)).size, sentence.facts.length);
  }
});

test("sentence length is drawn from 1 to n", () => {
  assert.equal(drawCount(10, 3, false, () => 0), 3);
  assert.equal(drawCount(10, 40, false, () => 0), 10);
  assert.equal(drawCount(10, 40, false, () => 0, true), 40);
  assert.equal(drawCount(10, 3, true, () => 0), 1);
  assert.equal(drawCount(10, 3, true, () => 0.999), 3);
  const varied = generatePlay({
    ...PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 12, simFrom: 1, simTo: 0, inject: 0 },
      { id: "B", facts: 1, simFrom: 1, simTo: 0, inject: 0 },
    ],
    noiseFacts: 1,
    window: 6,
    windowStep: 6,
    randomN: true,
    repeatFacts: false,
    factsPerSentence: 4,
  }, () => 0.5);
  assert.ok(varied.rowSentences.length > 1);
  for (const sentence of varied.rowSentences) {
    assert.ok(sentence.facts.length >= 1 && sentence.facts.length <= 4);
  }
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

test("class A draws each pair from its from-to range", () => {
  assert.equal(CLASS_PLAY_DEFAULTS.docs[0].simFrom, 1);
  assert.equal(CLASS_PLAY_DEFAULTS.docs[0].simTo, 0);
  assert.equal(CLASS_PLAY_DEFAULTS.researchNear, 0.47);
  assert.equal(CLASS_PLAY_DEFAULTS.researchFloor, 0.38);
  const world = generatePlay({
    ...CLASS_PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 4, simFrom: 1, simTo: 0, inject: 0 },
      { id: "B", facts: 3, simFrom: 0.25, simTo: -0.25, inject: 0 },
    ],
    noiseFacts: 4,
    researchIntra: false,
    window: 4,
    randomN: false,
    factsPerSentence: 2,
  }, () => 0.5);
  const sim = (left, right) => world.factSimilarities.get(JSON.stringify([left, right].sort()));
  assert.ok(Math.abs(sim("AF1", "AF2") - 0.5) < 1e-12);
  assert.ok(Math.abs(sim("AF1", "AF4") - 0.5) < 1e-12);
  assert.ok(sim("AF1", "XF1") >= 0 && sim("AF1", "XF1") <= 0.1);
  assert.ok(sim("AF1", "XF2") >= 0 && sim("AF1", "XF2") <= 0.1);
  assert.ok(Math.abs(sim("XF1", "XF2") - 0.5) < 1e-12);
  assert.ok(Math.abs(sim("BF1", "BF2") - 0) < 1e-12);
  assert.ok(sim("AF1", "BF1") >= -0.25 && sim("AF1", "BF1") <= 0.25);
});

test("research shape keeps class A in a tight band above the topic floor", () => {
  assert.equal(cohortExcess(1), 1);
  assert.equal(cohortExcess(8), 0);
  assert.ok(cohortExcess(2) > cohortExcess(5));
  const world = generatePlay({
    ...CLASS_PLAY_DEFAULTS,
    researchIntra: true,
    researchNear: 0.47,
    researchFloor: 0.38,
    researchNearB: 0.47,
    researchFloorB: 0.38,
    docs: [
      { id: "A", facts: 4, simFrom: 1, simTo: 0, inject: 0 },
      { id: "B", facts: 3, simFrom: 0.25, simTo: -0.25, inject: 0 },
    ],
    noiseFacts: 4,
    window: 4,
    randomN: false,
    factsPerSentence: 2,
  }, () => 0.5);
  const sim = (left, right) => world.factSimilarities.get(JSON.stringify([left, right].sort()));
  assert.ok(Math.abs(sim("AF1", "AF2") - 0.47) < 1e-12);
  assert.ok(sim("AF1", "AF4") < 0.47 && sim("AF1", "AF4") > 0.38);
  assert.ok(Math.abs(sim("BF1", "BF2") - 0.47) < 1e-12);
  assert.ok(Math.abs(sim("XF1", "XF2") - 0.47) < 1e-12);
  assert.ok(sim("AF1", "XF1") >= 0 && sim("AF1", "XF1") <= 0.1);
  assert.ok(sim("AF1", "XF2") >= 0 && sim("AF1", "XF2") <= 0.1);
  assert.ok(sim("BF1", "XF1") >= 0 && sim("BF1", "XF1") <= 0.1);
  assert.ok(sim("AF1", "BF1") >= -0.25 && sim("AF1", "BF1") <= 0.25);
});

test("class mix shares stay at 100 and the swap rebuilds both sets", () => {
  const balanced = balanceClassMix({ a: 60, negA: 20, b: 20 }, "a", 70);
  assert.deepEqual(balanced, { a: 70, negA: 15, b: 15 });
  assert.equal(balanced.a + balanced.negA + balanced.b, 100);
  assert.deepEqual(balanceClassMix({ a: 60, negA: 20, b: 20 }, "negA", 100), { a: 0, negA: 100, b: 0 });

  const swapped = generatePlay({
    ...CLASS_PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 4, simFrom: 1, simTo: 0, inject: 0 },
      { id: "B", facts: 4, simFrom: 0.25, simTo: -0.25, inject: 0 },
    ],
    noiseFacts: 4,
    swapPercent: 100,
    classMix: { a: 0, negA: 0, b: 100 },
    window: 4,
    randomN: false,
    factsPerSentence: 2,
  }, () => 0.5);
  const sourceIds = swapped.rowSentences.flatMap((sentence) => sentence.facts.map((fact) => fact.id));
  const incomingB = swapped.columnSentences.filter((sentence) => sentence.article === "B")
    .flatMap((sentence) => sentence.facts.map((fact) => fact.id));
  assert.ok(sourceIds.every((id) => id.startsWith("BF")));
  assert.ok(incomingB.every((id) => id.startsWith("AF")));

  const filled = generatePlay({
    ...CLASS_PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 4, simFrom: 1, simTo: 0, inject: 0 },
      { id: "B", facts: 5, simFrom: 0.25, simTo: -0.25, inject: 0 },
    ],
    noiseFacts: 3,
    swapPercent: 0,
    classMix: { a: 60, negA: 20, b: 20 },
    window: 20,
    randomN: false,
    factsPerSentence: 5,
  }, () => 0.2);
  const mixed = filled.columnSentences.filter((sentence) => sentence.article === "B")
    .flatMap((sentence) => sentence.facts.map((fact) => fact.id));
  assert.equal(mixed.length, 5);
  assert.equal(mixed.filter((id) => id.startsWith("AF")).length, 3);
  assert.equal(mixed.filter((id) => id.startsWith("XF")).length, 1);
  assert.equal(mixed.filter((id) => id.startsWith("BF")).length, 1);

  const beside = generatePlay({
    ...CLASS_PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 4, simFrom: 1, simTo: 0, inject: 0 },
      { id: "B", facts: 4, simFrom: 0.25, simTo: -0.25, inject: 0 },
    ],
    noiseFacts: 3,
    swapPercent: 50,
    classMix: { a: 60, negA: 20, b: 20 },
    window: 20,
    randomN: false,
    factsPerSentence: 4,
  }, () => 0.5);
  const besideB = beside.columnSentences.filter((sentence) => sentence.article === "B")
    .flatMap((sentence) => sentence.facts.map((fact) => fact.id));
  const keptInA = new Set(beside.rowSentences.flatMap((sentence) => sentence.facts.map((fact) => fact.id)));
  assert.equal(besideB.length, 4);
  assert.equal(besideB.filter((id) => id.startsWith("AF") && !keptInA.has(id)).length, 2);
  assert.equal(besideB.filter((id) => id.startsWith("AF")).length, 3);
  assert.equal(besideB.filter((id) => id.startsWith("XF")).length, 1);
  assert.equal(besideB.filter((id) => id.startsWith("BF")).length, 0);
});

test("class experiment repeats the same settings and averages the documents", () => {
  const report = runClassExperiments({
    ...CLASS_PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 6, simFrom: 1, simTo: 0, inject: 0 },
      { id: "B", facts: 6, simFrom: 0.25, simTo: -0.25, inject: 0 },
    ],
    noiseFacts: 4,
    window: 4,
    factsPerSentence: 2,
    randomN: false,
  }, 3);
  assert.equal(report.runs, 3);
  assert.equal(report.experiments.length, 3);
  assert.ok(report.settings.some((line) => line.includes("Wewnątrz A")));
  assert.ok(report.experiments[0].data.includes("Zdania"));
  assert.equal(report.experiments[0].results.length, 5);
  assert.equal(report.means.length, 6);
  const again = runClassExperiments({
    ...CLASS_PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 6, simFrom: 1, simTo: 0, inject: 0 },
      { id: "B", facts: 6, simFrom: 0.25, simTo: -0.25, inject: 0 },
    ],
    noiseFacts: 4,
    window: 4,
    factsPerSentence: 2,
    randomN: false,
  }, 3);
  assert.equal(again.experiments[0].data, report.experiments[0].data);
  assert.deepEqual(again.experiments[0].results, report.experiments[0].results);
});

test("sentence playground keeps one sentence per class unit", () => {
  const world = generatePlay({
    ...SENTENCE_PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 4, simFrom: 1, simTo: 0, inject: 0 },
      { id: "B", facts: 3, simFrom: 0.25, simTo: -0.25, inject: 0 },
    ],
    noiseFacts: 4,
    swapPercent: 0,
    classMix: { a: 0, negA: 0, b: 100 },
  }, () => 0.5);
  assert.equal(world.settings.sentenceUnits, true);
  assert.ok(world.rowSentences.every((sentence) => sentence.facts.length === 1 && sentence.text === sentence.facts[0].id));
  assert.ok(world.columnSentences.every((sentence) => sentence.facts.length === 1 && sentence.text === sentence.facts[0].id));
  assert.deepEqual(world.rowSentences.map((sentence) => sentence.text), ["AS1", "AS2", "AS3", "AS4"]);
  assert.equal(new Set([...world.rowSentences, ...world.columnSentences].map((sentence) => sentence.id)).size, world.rowSentences.length + world.columnSentences.length);
  assert.ok(world.columnSentences.some((sentence) => sentence.text.startsWith("BS")));
  assert.ok(world.columnSentences.some((sentence) => sentence.text.startsWith("XS")));
  assert.equal(world.rowSentences.length, 4);
  const report = runClassExperiments({
    ...SENTENCE_PLAY_DEFAULTS,
    docs: [
      { id: "A", facts: 4, simFrom: 1, simTo: 0, inject: 0 },
      { id: "B", facts: 3, simFrom: 0.25, simTo: -0.25, inject: 0 },
    ],
    noiseFacts: 4,
  }, 1);
  assert.ok(report.settings.some((line) => line.includes("jedną jednostką")));
  assert.ok(report.experiments[0].data.includes("Jedno zdanie klasy"));
  assert.ok(report.means.some((item) => item.label === "Zdania A w dokumencie"));
});

test("added articles skip the noise letter", () => {
  assert.equal(nextArticleId(["A", "B"]), "C");
  assert.equal(nextArticleId(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W"]), "Y");
});

test("diverse mix uses the same 20 percent swap and 60/20/20 rest as the class playground", () => {
  const sentence = (id) => ({ id, text: id });
  const poolA = Array.from({ length: 10 }, (_, index) => sentence(`A${index + 1}`));
  const poolB = Array.from({ length: 10 }, (_, index) => sentence(`B${index + 1}`));
  const poolX = Array.from({ length: 10 }, (_, index) => sentence(`X${index + 1}`));
  const mixed = mixDiverseSequences(poolA, poolB, poolX, mixRng(1));
  assert.equal(mixed.sourceA.length, 10);
  assert.equal(mixed.mixedB.length, 10);
  const sourceB = mixed.sourceA.filter((item) => item.id.startsWith("B")).length;
  const incomingA = mixed.mixedB.filter((item) => item.text.startsWith("A")).length;
  const incomingX = mixed.mixedB.filter((item) => item.text.startsWith("X")).length;
  const incomingB = mixed.mixedB.filter((item) => item.text.startsWith("B")).length;
  assert.equal(sourceB, 2);
  assert.equal(incomingA, 2 + 5);
  assert.equal(incomingX, 2);
  assert.equal(incomingB, 1);
  assert.equal(new Set([...mixed.sourceA, ...mixed.mixedB].map((item) => item.id)).size, 20);
});

test("diverse mix without -A keeps 60/20/20 slots and adds no -A sentences", () => {
  const sentence = (id) => ({ id, text: id });
  const poolA = Array.from({ length: 10 }, (_, index) => sentence(`A${index + 1}`));
  const poolB = Array.from({ length: 10 }, (_, index) => sentence(`B${index + 1}`));
  const mixed = mixDiverseSequences(poolA, poolB, [], mixRng(1));
  assert.equal(mixed.sourceA.length, 10);
  assert.equal(mixed.mixedB.length, 8);
  const sourceB = mixed.sourceA.filter((item) => item.id.startsWith("B")).length;
  const incomingA = mixed.mixedB.filter((item) => item.text.startsWith("A")).length;
  const incomingX = mixed.mixedB.filter((item) => item.text.startsWith("X")).length;
  const incomingB = mixed.mixedB.filter((item) => item.text.startsWith("B")).length;
  assert.equal(sourceB, 2);
  assert.equal(incomingA, 2 + 5);
  assert.equal(incomingX, 0);
  assert.equal(incomingB, 1);
});
