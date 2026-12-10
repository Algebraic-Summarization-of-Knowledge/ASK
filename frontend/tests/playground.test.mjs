import assert from "node:assert/strict";
import test from "node:test";
import {
  PLAY_DEFAULTS,
  drawCount,
  generatePlay,
  labelSimilarity,
  nextArticleId,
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
  const mean = scoreFacts(rows, columns, similarity, false);
  const best = scoreFacts(rows, columns, similarity, true);
  assert.ok(Math.abs(mean - (1 + 8 * 0.25) / 9) < 1e-9);
  assert.ok(Math.abs(best - (1 + 0.25 + 0.25) / 3) < 1e-9);
  assert.equal(labelSimilarity(mean, PLAY_DEFAULTS), "A");
  assert.equal(labelSimilarity(best, PLAY_DEFAULTS), "F");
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

test("added articles skip the noise letter", () => {
  assert.equal(nextArticleId(["A", "B"]), "C");
  assert.equal(nextArticleId(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W"]), "Y");
});
