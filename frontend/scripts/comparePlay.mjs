import { writeFileSync } from "node:fs";
import {
  CLASS_PLAY_DEFAULTS,
  SENTENCE_PLAY_DEFAULTS,
  createPlayEngine,
  generatePlay,
  pictureOf,
} from "../src/playgroundModel.ts";

const THRESHOLDS = {
  klasy: {
    duplicateFrom: 0.9,
    duplicateTo: 1,
    fusionFrom: 0.5,
    fusionTo: 0.9,
    addFrom: 0.1,
    addTo: 0.5,
    rejectFrom: -1,
    rejectTo: 0.1,
  },
};

function benchmarkRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function decisionsOf(world) {
  const log = createPlayEngine(world).run().log;
  const counts = { D: 0, F: 0, A: 0, R: 0 };
  for (const step of log) counts[step.label] += 1;
  const incoming = log.length || 1;
  return {
    D: (100 * counts.D) / incoming,
    F: (100 * counts.F) / incoming,
    A: (100 * counts.A) / incoming,
    R: (100 * counts.R) / incoming,
    finalSentences: createPlayEngine(world).run().source.length,
  };
}

function runCondition(id, label, base, thresholdId) {
  const settings = { ...base, ...THRESHOLDS[thresholdId] };
  const rows = [];
  for (let seed = 1; seed <= 100; seed += 1) {
    const world = generatePlay(settings, benchmarkRng(seed));
    const picture = pictureOf(world);
    const decisions = decisionsOf(world);
    rows.push({
      aCoverage: picture.sentences === 0 ? 1 : picture.aSentences / picture.sentences,
      aUnits: picture.aFactsSeen === 0 ? 1 : picture.aFacts / picture.aFactsSeen,
      bEntered: picture.bFacts,
      bSeen: picture.bFactsSeen,
      negEntered: picture.negAFacts,
      negSeen: picture.negASeen,
      negHit: picture.negAFacts > 0,
      purity: picture.aShare,
      finalSentences: picture.sentences,
      decisions,
    });
  }
  return {
    id,
    label,
    system: base.sentenceUnits ? "zdania" : "fakty",
    thresholds: thresholdId,
    runs: rows.length,
    aCoverageMean: mean(rows.map((row) => row.aCoverage)),
    aCoverageMin: Math.min(...rows.map((row) => row.aCoverage)),
    aUnitMean: mean(rows.map((row) => row.aUnits)),
    bMean: mean(rows.map((row) => row.bEntered)),
    bSeenMean: mean(rows.map((row) => row.bSeen)),
    negMean: mean(rows.map((row) => row.negEntered)),
    negSeenMean: mean(rows.map((row) => row.negSeen)),
    negDocs: rows.filter((row) => row.negHit).length,
    purityMean: mean(rows.map((row) => row.purity)),
    purityMin: Math.min(...rows.map((row) => row.purity)),
    finalSentences: mean(rows.map((row) => row.finalSentences)),
    decisions: {
      D: mean(rows.map((row) => row.decisions.D)),
      F: mean(rows.map((row) => row.decisions.F)),
      A: mean(rows.map((row) => row.decisions.A)),
      R: mean(rows.map((row) => row.decisions.R)),
    },
  };
}

const conditions = [
  runCondition("fakty-klasy", "Playground faktów, progi klas", CLASS_PLAY_DEFAULTS, "klasy"),
  runCondition("zdania-klasy", "Playground zdań, progi klas", SENTENCE_PLAY_DEFAULTS, "klasy"),
];

const out = new URL("../src/researchData/playgroundComparePlay.json", import.meta.url);
writeFileSync(out, JSON.stringify({ runs: 100, conditions }, null, 2));
for (const condition of conditions) {
  console.log(
    condition.id,
    "Azdania",
    (condition.aCoverageMean * 100).toFixed(1),
    "Ajedn",
    (condition.aUnitMean * 100).toFixed(1),
    "B",
    condition.bMean.toFixed(1),
    "-A",
    condition.negMean.toFixed(1),
    "docs",
    condition.negDocs,
    "udzial",
    (condition.purityMean * 100).toFixed(1),
  );
}
