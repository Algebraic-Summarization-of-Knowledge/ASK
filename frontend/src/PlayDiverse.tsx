import { useEffect, useMemo, useState } from "react";
import Button from "./components/Button";

type Topic = { folder: string; articles: { file: string; title: string }[] };
type Sentence = {
  id: string;
  text: string;
  embedding: number[];
  previous: number[] | null;
  next: number[] | null;
  file: string;
};
type Article = { file: string; title: string; sentences: Omit<Sentence, "file">[] };
type Loaded = { folder: string; source: Article; others: Article[]; mix?: boolean; mixNegative?: boolean; negativeTitle?: string };
type MixMode = "off" | "mix" | "mixNeg";
type Thresholds = {
  duplicateFrom: number;
  duplicateTo: number;
  fusionFrom: number;
  fusionTo: number;
  addFrom: number;
  addTo: number;
  rejectFrom: number;
  rejectTo: number;
};
type Label = "D" | "F" | "A" | "R";
type Step = { id: string; label: Label; sim: number; incoming: string; target: string | null; targetId: string | null; result: string | null };
type TraceQueueItem = { id: string; sim: number; label: Label; target: string | null };
type TraceFrame = {
  sourceKeys: string[];
  pendingKeys: string[];
  queue: TraceQueueItem[];
  operation: Step | null;
  comparisons: number;
  updatedComparisons: number;
};
type MergeTrace = {
  frames: TraceFrame[];
  book: Record<string, Sentence>;
  context: boolean;
  limits: Thresholds;
};
type BenchRow = {
  folder: string;
  sourceIndex: number;
  sourceTitle: string;
  sourceSentences: number;
  otherSentences: number;
  min: number;
  median: number;
  max: number;
  start: Record<Label, number>;
  merge: Record<Label, number>;
  finalSentences: number;
};
type SourceMode = "random" | "1" | "2" | "3" | "4" | "5";

const WHY = [
  "Badania nie wyznaczają tych progów. Są punktem startowym na skali cosinusa MiniLM.",
  "D zaczyna się od 0,90, tak jak w playgroundzie klas. Taki wynik oznacza prawie ten sam tekst.",
  "R kończy się na 0,28. W badaniu odległości zdań średnia par z tego samego artykułu przy losowej kolejności wynosi około 0,26, a próg okien kontekstowych około 0,22. Para poniżej 0,28 jest słabsza od zwykłego tła jednego artykułu.",
  "A obejmuje 0,28–0,55. Tu mieszczą się pary wyraźniejsze od tła, w tym okolice średniej sąsiadów 0,35. Taka para może wejść jako osobne zdanie.",
  "F zaczyna się od 0,55, wyraźnie powyżej średniej sąsiadów. Fuzja dotyczy zdań na tyle bliskich, że da się je złożyć w jedno.",
];

const START: Thresholds = {
  duplicateFrom: 0.9,
  duplicateTo: 1,
  fusionFrom: 0.55,
  fusionTo: 0.9,
  addFrom: 0.28,
  addTo: 0.55,
  rejectFrom: 0,
  rejectTo: 0.28,
};

const CONTEXT = { previous: 0.196, lead: 0.614, next: 0.19 };

function cosine(left: number[], right: number[]): number {
  let dot = 0;
  for (let i = 0; i < left.length; i += 1) dot += left[i] * right[i];
  return dot;
}

/** Cosinus MiniLM zostaje na skali od −1 do 1. */
function unit(value: number): number {
  return Math.min(1, Math.max(-1, value));
}

function sentenceScore(source: Sentence, other: Sentence, context: boolean): number {
  const lead = cosine(source.embedding, other.embedding);
  if (!context) return unit(lead);
  let weight = CONTEXT.lead;
  let score = CONTEXT.lead * lead;
  if (source.previous && other.previous) {
    weight += CONTEXT.previous;
    score += CONTEXT.previous * cosine(source.previous, other.previous);
  }
  if (source.next && other.next) {
    weight += CONTEXT.next;
    score += CONTEXT.next * cosine(source.next, other.next);
  }
  return unit(score / weight);
}

function covers(sim: number, from: number, to: number): boolean {
  const low = Math.min(from, to);
  const high = Math.max(from, to);
  return sim >= low && sim <= high;
}

function labelOf(sim: number, limits: Thresholds): Label {
  if (covers(sim, limits.duplicateFrom, limits.duplicateTo)) return "D";
  if (covers(sim, limits.fusionFrom, limits.fusionTo)) return "F";
  if (covers(sim, limits.addFrom, limits.addTo)) return "A";
  return "R";
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function withFile(article: Article): Sentence[] {
  return article.sentences.map((sentence) => ({ ...sentence, file: article.file }));
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function share(part: number, whole: number): string {
  if (whole <= 0) return "0%";
  return `${((100 * part) / whole).toFixed(1)}%`;
}

function benchMeans(rows: BenchRow[]): { label: string; value: string }[] {
  const incoming = rows.reduce((sum, row) => sum + row.otherSentences, 0);
  const merged = { D: 0, F: 0, A: 0, R: 0 };
  const started = { D: 0, F: 0, A: 0, R: 0 };
  for (const row of rows) {
    for (const label of ["D", "F", "A", "R"] as const) {
      merged[label] += row.merge[label];
      started[label] += row.start[label];
    }
  }
  return [
    { label: "Tematy", value: String(rows.length) },
    { label: "Średnia mediana podobieństwa", value: mean(rows.map((row) => row.median)).toFixed(3) },
    { label: "Średnie największe podobieństwo", value: mean(rows.map((row) => row.max)).toFixed(3) },
    { label: "Najwyższe podobieństwo w przebiegu", value: (rows.length ? Math.max(...rows.map((row) => row.max)) : 0).toFixed(3) },
    { label: "Start D / F / A / R", value: `${share(started.D, incoming)} / ${share(started.F, incoming)} / ${share(started.A, incoming)} / ${share(started.R, incoming)}` },
    { label: "Scalanie D / F / A / R", value: `${share(merged.D, incoming)} / ${share(merged.F, incoming)} / ${share(merged.A, incoming)} / ${share(merged.R, incoming)}` },
    { label: "Średnio zdań w źródle", value: mean(rows.map((row) => row.sourceSentences)).toFixed(1) },
    { label: "Średnio zdań na końcu", value: mean(rows.map((row) => row.finalSentences)).toFixed(1) },
    { label: "Tematy z choć jednym D", value: `${rows.filter((row) => row.merge.D > 0).length} z ${rows.length}` },
    { label: "Tematy z choć jedną fuzją", value: `${rows.filter((row) => row.merge.F > 0).length} z ${rows.length}` },
  ];
}

function benchNotes(rows: BenchRow[], limits: Thresholds): string[] {
  if (rows.length === 0) return [];
  const incoming = rows.reduce((sum, row) => sum + row.otherSentences, 0);
  const merged = { D: 0, F: 0, A: 0, R: 0 };
  for (const row of rows) {
    for (const label of ["D", "F", "A", "R"] as const) merged[label] += row.merge[label];
  }
  const dominant = (["D", "F", "A", "R"] as const).reduce((best, label) => (merged[label] > merged[best] ? label : best), "D");
  const names = { D: "D", F: "F", A: "A", R: "R" };
  const top = rows.reduce((best, row) => (row.max > best.max ? row : best), rows[0]);
  const grown = mean(rows.map((row) => row.finalSentences - row.sourceSentences));
  return [
    `Policzono tematów: ${rows.length}. Progi tego przebiegu: D od ${limits.duplicateFrom}, F od ${limits.fusionFrom}, A od ${limits.addFrom}, R do ${limits.rejectTo}.`,
    `Średnia mediana podobieństwa par wynosi ${mean(rows.map((row) => row.median)).toFixed(3)}, a średnie największe podobieństwo w temacie ${mean(rows.map((row) => row.max)).toFixed(3)}.`,
    `Najwyższe podobieństwo całego przebiegu to ${top.max.toFixed(3)} w temacie ${top.folder}.`,
    `Przy scalaniu najczęściej pada etykieta ${names[dominant]}: ${share(merged[dominant], incoming)} zdań z pozostałych artykułów.`,
    `Dostało D ${share(merged.D, incoming)}, F ${share(merged.F, incoming)}, A ${share(merged.A, incoming)}, R ${share(merged.R, incoming)}.`,
    `Tematów z choć jednym D: ${rows.filter((row) => row.merge.D > 0).length}. Tematów z choć jedną fuzją: ${rows.filter((row) => row.merge.F > 0).length}.`,
    `Scalony dokument ma średnio o ${grown.toFixed(1)} zdań więcej niż artykuł źródłowy.`,
    "To jest odczyt liczb z tego przebiegu. Progi nadal są punktem startowym do dalszej oceny.",
  ];
}

function bestMatch(source: Sentence[], incoming: Sentence, context: boolean): { target: Sentence | null; sim: number } {
  let target: Sentence | null = null;
  let sim = Number.NEGATIVE_INFINITY;
  for (const sentence of source) {
    const value = sentenceScore(sentence, incoming, context);
    if (target === null || value > sim) {
      target = sentence;
      sim = value;
    }
  }
  return { target, sim };
}

export default function PlayDiverse() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [folder, setFolder] = useState("");
  const [source, setSource] = useState("");
  const [others, setOthers] = useState<string[]>([]);
  const [limits, setLimits] = useState<Thresholds>(START);
  const [context, setContext] = useState(false);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [labeled, setLabeled] = useState(true);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [trace, setTrace] = useState<MergeTrace | null>(null);
  const [documentText, setDocumentText] = useState<string[]>([]);
  const [openBin, setOpenBin] = useState<number | null>(null);
  const [binShown, setBinShown] = useState(40);
  const [matrixOpen, setMatrixOpen] = useState(false);
  const [pdfNote, setPdfNote] = useState("");
  const [topicCount, setTopicCount] = useState(0);
  const [sourceMode, setSourceMode] = useState<SourceMode>("random");
  const [seed, setSeed] = useState(1);
  const [mixMode, setMixMode] = useState<MixMode>("off");
  const [benchBusy, setBenchBusy] = useState(false);
  const [benchNote, setBenchNote] = useState("");
  const [benchRows, setBenchRows] = useState<BenchRow[]>([]);
  const [benchMeansState, setBenchMeansState] = useState<{ label: string; value: string }[]>([]);
  const [benchNotesState, setBenchNotesState] = useState<string[]>([]);

  useEffect(() => {
    fetch("/api/topics")
      .then((response) => response.json())
      .then((data) => {
        const next = data.topics ?? [];
        setTopics(next);
        setTopicCount(next.length);
      })
      .catch(() => setErr("Nie udało się wczytać działów DiverseSumm."));
  }, []);

  const topic = topics.find((item) => item.folder === folder);
  const sourceSentences = useMemo(() => (loaded ? withFile(loaded.source) : []), [loaded]);
  const otherSentences = useMemo(
    () => (loaded ? loaded.others.flatMap((article) => withFile(article)) : []),
    [loaded],
  );
  const matrix = useMemo(
    () => sourceSentences.map((row) => otherSentences.map((column) => sentenceScore(row, column, context))),
    [sourceSentences, otherSentences, context],
  );
  const flat = matrix.flat();
  const bestLabels = otherSentences.map((incoming) => {
    const match = bestMatch(sourceSentences, incoming, context);
    return labelOf(match.sim, limits);
  });

  function pickFolder(name: string) {
    const next = topics.find((item) => item.folder === name);
    const files = next?.articles.map((article) => article.file) ?? [];
    setFolder(name);
    setSource(files[0] ?? "");
    setOthers(files.slice(1));
    setLoaded(null);
    setSteps(null);
    setTrace(null);
    setDocumentText([]);
    setOpenBin(null);
    setMatrixOpen(false);
    setPdfNote("");
    setErr("");
  }

  function toggleOther(file: string) {
    setOthers((current) => (current.includes(file) ? current.filter((item) => item !== file) : [...current, file]));
    setLoaded(null);
    setSteps(null);
    setTrace(null);
    setOpenBin(null);
    setMatrixOpen(false);
  }

  async function compute(mixOverride?: MixMode) {
    const mixNow = mixOverride ?? mixMode;
    setBusy("liczę");
    setErr("");
    setSteps(null);
    setTrace(null);
    setDocumentText([]);
    setOpenBin(null);
    setMatrixOpen(false);
    setPdfNote("");
    try {
      const response = await fetch("/api/diverse-play", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder,
          source,
          others,
          mix: mixNow !== "off",
          mixNegative: mixNow === "mixNeg",
          seed: 1,
        }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        setErr(typeof data.error === "string" ? data.error : "Nie udało się policzyć podobieństw.");
        setLoaded(null);
      } else {
        setLoaded(data);
      }
    } catch {
      setErr("Brak połączenia z API.");
      setLoaded(null);
    }
    setBusy("");
  }

  async function merge() {
    if (!loaded) return;
    setBusy("scalam");
    setErr("");
    setTrace(null);
    let current = sourceSentences.map((sentence) => ({ ...sentence }));
    const pending = otherSentences.map((sentence) => ({ ...sentence }));
    const log: Step[] = [];
    const priority: Record<Label, number> = { D: 0, F: 1, A: 2, R: 3 };
    const book: Record<string, Sentence> = {};
    for (const sentence of current) book[sentence.id] = sentence;
    for (const sentence of pending) book[sentence.id] = sentence;
    let sourceKeys = current.map((sentence) => sentence.id);
    let pendingKeys = pending.map((sentence) => sentence.id);
    const limitsNow = { ...limits };
    const contextNow = context;
    const rank = (source: Sentence[], waiting: Sentence[]): TraceQueueItem[] => waiting.map((incoming) => {
      const match = bestMatch(source, incoming, contextNow);
      return { id: incoming.id, sim: match.sim, label: labelOf(match.sim, limitsNow), target: match.target?.id ?? null };
    }).sort((left, right) => priority[left.label] - priority[right.label] || right.sim - left.sim);
    const frames: TraceFrame[] = [{
      sourceKeys: [...sourceKeys],
      pendingKeys: [...pendingKeys],
      queue: rank(current, pending),
      operation: null,
      comparisons: current.length * pending.length,
      updatedComparisons: 0,
    }];
    let updatedComparisons = 0;
    let fusionCount = 0;
    try {
      while (pending.length > 0) {
        const ranked = pending.map((incoming) => {
          const match = bestMatch(current, incoming, contextNow);
          return { incoming, ...match, label: labelOf(match.sim, limitsNow) };
        }).sort((left, right) => priority[left.label] - priority[right.label] || right.sim - left.sim);
        const chosen = ranked[0];
        const at = pending.findIndex((sentence) => sentence.id === chosen.incoming.id);
        pending.splice(at, 1);
        pendingKeys.splice(at, 1);
        let result: string | null = null;
        if (chosen.label === "A" && chosen.target) {
          const index = current.findIndex((sentence) => sentence.id === chosen.target!.id);
          const inserted = { ...chosen.incoming, previous: null, next: null };
          const key = `${inserted.id}#in`;
          book[key] = inserted;
          current.splice(index + 1, 0, inserted);
          sourceKeys.splice(index + 1, 0, key);
          result = chosen.incoming.text;
        } else if (chosen.label === "F" && chosen.target) {
          const index = current.findIndex((sentence) => sentence.id === chosen.target!.id);
          const joined = current[index].text.includes(chosen.incoming.text)
            ? current[index].text
            : `${current[index].text} ${chosen.incoming.text}`;
          const response = await fetch("/api/diverse-embed", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ texts: [joined] }),
          });
          const data = await response.json();
          if (!response.ok || !data.embeddings?.[0]) throw new Error("Nie udało się policzyć zdania po fuzji.");
          fusionCount += 1;
          const fused = {
            ...current[index],
            text: joined,
            embedding: data.embeddings[0],
            previous: null,
            next: null,
          };
          const key = `${fused.id}#f${fusionCount}`;
          book[key] = fused;
          current[index] = fused;
          sourceKeys[index] = key;
          result = joined;
        }
        const operation: Step = {
          id: chosen.incoming.id,
          label: chosen.label,
          sim: chosen.sim,
          incoming: chosen.incoming.text,
          target: chosen.target?.text ?? null,
          targetId: chosen.target?.id ?? null,
          result,
        };
        log.push(operation);
        if (pending.length > 0) updatedComparisons += current.length * pending.length;
        frames.push({
          sourceKeys: [...sourceKeys],
          pendingKeys: [...pendingKeys],
          queue: rank(current, pending),
          operation,
          comparisons: frames[0].comparisons,
          updatedComparisons,
        });
      }
      setSteps(log);
      setTrace({ frames, book, context: contextNow, limits: limitsNow });
      setDocumentText(current.map((sentence) => sentence.text));
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Scalanie przerwane.");
    }
    setBusy("");
  }

  async function runBenchmark() {
    const chosen = topics.slice(0, Math.max(1, Math.min(topics.length, Math.round(topicCount) || topics.length)));
    if (chosen.length === 0) {
      setBenchNote("Brak tematów DiverseSumm.");
      return;
    }
    const limitsNow = { ...limits };
    const contextNow = context;
    const modeNow = sourceMode;
    const seedNow = Math.max(1, Math.round(seed) || 1);
    setBenchBusy(true);
    setBenchRows([]);
    setBenchMeansState([]);
    setBenchNotesState([]);
    const rows: BenchRow[] = [];
    const failures: string[] = [];
    for (let index = 0; index < chosen.length; index += 1) {
      const topicItem = chosen[index];
      setBenchNote(`Temat ${index + 1} z ${chosen.length}: ${topicItem.folder}`);
      try {
        const response = await fetch("/api/diverse-benchmark-topic", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            folder: topicItem.folder,
            sourceMode: modeNow,
            seed: seedNow,
            limits: limitsNow,
            context: contextNow,
          }),
        });
        const data = await response.json();
        if (!response.ok || data.error) {
          failures.push(`${topicItem.folder}: ${typeof data.error === "string" ? data.error : "błąd"}`);
        } else {
          rows.push(data);
          setBenchRows([...rows]);
        }
      } catch {
        failures.push(`${topicItem.folder}: brak połączenia z API`);
        break;
      }
    }
    const means = benchMeans(rows);
    const notes = benchNotes(rows, limitsNow);
    if (failures.length > 0) notes.push(`Pominięte tematy: ${failures.join("; ")}`);
    setBenchMeansState(means);
    setBenchNotesState(notes);
    if (rows.length === 0) {
      setBenchNote(failures[0] ?? "Benchmark nie policzył żadnego tematu.");
      setBenchBusy(false);
      return;
    }
    setBenchNote("Zapisuję PDF…");
    const sourceLabel = modeNow === "random" ? `losowo, seed ${seedNow}` : `artykuł ${modeNow}`;
    try {
      const response = await fetch("/api/diverse-benchmark-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: [
            `Tematy: ${rows.length} z ${topics.length}.`,
            `Źródło: ${sourceLabel}. Pozostałe artykuły tematu wchodzą w całości.`,
            `D [${limitsNow.duplicateFrom}; ${limitsNow.duplicateTo}]`,
            `F [${limitsNow.fusionFrom}; ${limitsNow.fusionTo}]`,
            `A [${limitsNow.addFrom}; ${limitsNow.addTo}]`,
            `R [${limitsNow.rejectFrom}; ${limitsNow.rejectTo}]`,
            contextNow ? "Wynik z oknem kontekstowym." : "Wynik z cosinusa samych zdań.",
          ],
          why: WHY,
          topics: rows.map((row) => ({
            folder: row.folder,
            lines: [
              `Źródło: artykuł ${row.sourceIndex}, ${row.sourceTitle}.`,
              `Zdania źródła: ${row.sourceSentences}. Zdania pozostałych: ${row.otherSentences}.`,
              `Podobieństwo min ${row.min.toFixed(3)}, mediana ${row.median.toFixed(3)}, max ${row.max.toFixed(3)}.`,
              `Najlepsze dopasowania na starcie: D ${row.start.D}, F ${row.start.F}, A ${row.start.A}, R ${row.start.R}.`,
              `Scalanie: D ${row.merge.D}, F ${row.merge.F}, A ${row.merge.A}, R ${row.merge.R}.`,
              `Zdania na końcu: ${row.finalSentences}.`,
            ],
          })),
          means,
          notes,
        }),
      });
      if (!response.ok || !response.headers.get("content-type")?.includes("pdf")) {
        const data = await response.json().catch(() => ({}));
        setBenchNote(typeof data.error === "string" ? data.error : "Średnie są policzone. PDF nie został zapisany.");
        setBenchBusy(false);
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "ask-diversesumm-benchmark.pdf";
      link.click();
      URL.revokeObjectURL(url);
      setBenchNote("PDF pobrany. Kopia jest w reports/benchmark.");
    } catch {
      setBenchNote("Średnie są policzone. Brak połączenia z API, PDF nie został zapisany.");
    }
    setBenchBusy(false);
  }

  function patchLimit(key: keyof Thresholds, value: number) {
    setLimits((current) => ({ ...current, [key]: value }));
    setSteps(null);
    setTrace(null);
  }

  const counts = { D: 0, F: 0, A: 0, R: 0 };
  for (const label of bestLabels) counts[label] += 1;
  const bins = Array.from({ length: 20 }, () => 0);
  const binOf = (value: number) => Math.min(19, Math.max(0, Math.floor((Math.min(1, Math.max(-1, value)) + 1) * 10)));
  for (const value of flat) bins[binOf(value)] += 1;
  const pairs = flat.map((value, index) => ({
    value,
    row: Math.floor(index / Math.max(1, otherSentences.length)),
    column: index % Math.max(1, otherSentences.length),
  }));
  const strongest = [...pairs].sort((left, right) => right.value - left.value).slice(0, 20);
  const binPairs = openBin === null
    ? []
    : pairs.filter((pair) => binOf(pair.value) === openBin)
      .sort((left, right) => right.value - left.value);

  async function savePdf() {
    if (!steps) return;
    setPdfNote("Zapisuję PDF…");
    const payload = {
      folder,
      source: loaded?.source.title ?? source,
      others: (loaded?.others ?? []).map((article) => article.title),
      thresholds: [
        `D [${limits.duplicateFrom}; ${limits.duplicateTo}]`,
        `F [${limits.fusionFrom}; ${limits.fusionTo}]`,
        `A [${limits.addFrom}; ${limits.addTo}]`,
        `R [${limits.rejectFrom}; ${limits.rejectTo}]`,
        context ? "Wynik z oknem kontekstowym." : "Wynik z cosinusa samych zdań.",
      ],
      why: WHY,
      stats: [
        `Zdania źródła: ${sourceSentences.length}.`,
        `Zdania pozostałych: ${otherSentences.length}.`,
        `Najmniejsze podobieństwo: ${flat.length ? Math.min(...flat).toFixed(3) : "brak"}.`,
        `Mediana: ${median(flat).toFixed(3)}.`,
        `Największe podobieństwo: ${flat.length ? Math.max(...flat).toFixed(3) : "brak"}.`,
      ],
      merge: [
        `D ${steps.filter((step) => step.label === "D").length}, F ${steps.filter((step) => step.label === "F").length}, A ${steps.filter((step) => step.label === "A").length}, R ${steps.filter((step) => step.label === "R").length}.`,
      ],
      document: documentText,
    };
    try {
      const response = await fetch("/api/diverse-article-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok || !response.headers.get("content-type")?.includes("pdf")) {
        const data = await response.json().catch(() => ({}));
        setPdfNote(typeof data.error === "string" ? data.error : "PDF nie został zapisany.");
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "ask-diversesumm.pdf";
      link.click();
      URL.revokeObjectURL(url);
      setPdfNote("PDF pobrany. Kopia jest w reports/benchmark.");
    } catch {
      setPdfNote("Brak połączenia z API, PDF nie został zapisany.");
    }
  }

  return (
    <div className="play-diverse">
      <p>
        Podobieństwo to cosinus zdań MiniLM na skali od −1 do 1.
        Badanie odległości zdań i badanie porównania modeli nie wyznaczają progów D, F, A ani R.
        Progi poniżej są punktem startowym do sprawdzenia na policzonej macierzy.
      </p>
      <details className="play-detail">
        <summary>Dlaczego takie progi</summary>
        <ul className="play-notes">
          {WHY.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </details>
      <p>
        Przy scalaniu fuzja skleja oba zdania i liczy embedding od nowa. Po zmianie zdania kontekst sąsiadów już nie wchodzi do wyniku.
      </p>
      <label className="play-field">
        <span>Dział DiverseSumm</span>
        <select value={folder} onChange={(event) => pickFolder(event.target.value)}>
          <option value="">Wybierz</option>
          {topics.map((item) => (
            <option key={item.folder} value={item.folder}>{item.folder} ({item.articles.length})</option>
          ))}
        </select>
      </label>
      {topic ? (
        <div className="play-diverse-articles">
          {topic.articles.map((article) => (
            <div key={article.file} className="play-diverse-article">
              <label>
                <input
                  type="radio"
                  name="diverse-source"
                  checked={source === article.file}
                  onChange={() => {
                    setSource(article.file);
                    setOthers((current) => current.filter((file) => file !== article.file));
                    setLoaded(null);
                  }}
                />
                Źródło
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={others.includes(article.file)}
                  disabled={source === article.file}
                  onChange={() => toggleOther(article.file)}
                />
                Reszta
              </label>
              <span>{article.title}</span>
            </div>
          ))}
        </div>
      ) : null}
      <div className="play-fields">
        {([
          ["duplicateFrom", "D od"],
          ["duplicateTo", "D do"],
          ["fusionFrom", "F od"],
          ["fusionTo", "F do"],
          ["addFrom", "A od"],
          ["addTo", "A do"],
          ["rejectFrom", "R od"],
          ["rejectTo", "R do"],
        ] as const).map(([key, label]) => (
          <label key={key} className="play-field">
            <span>{label}</span>
            <input
              type="number"
              step={0.01}
              min={-1}
              max={1}
              value={limits[key]}
              onChange={(event) => patchLimit(key, Number(event.target.value))}
            />
          </label>
        ))}
      </div>
      <label className="check">
        <input type="checkbox" checked={context} onChange={() => { setContext((value) => !value); setSteps(null); setTrace(null); }} />
        Wynik z oknem kontekstowym: previous 0,196, lead 0,614, next 0,190. Brakujący sąsiad wypada, a reszta wag jest skalowana do 1.
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={mixMode === "mix"}
          onChange={() => {
            const next: MixMode = mixMode === "mix" ? "off" : "mix";
            setMixMode(next);
            setSteps(null);
            setTrace(null);
            setDocumentText([]);
            if (loaded) void compute(next);
            else setLoaded(null);
          }}
        />
        Mieszaj zbiory bez artykułu −A: zamiana 20% zdań źródła ze zdaniami pozostałych artykułów, potem pozostałe miejsca B: 60% z reszty źródła, 20% z pustej klasy −A i 20% z pozostałych zdań B. Wagi 60/20/20 zostają, a puste miejsca −A nie dokładają zdań.
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={mixMode === "mixNeg"}
          onChange={() => {
            const next: MixMode = mixMode === "mixNeg" ? "off" : "mixNeg";
            setMixMode(next);
            setSteps(null);
            setTrace(null);
            setDocumentText([]);
            if (loaded) void compute(next);
            else setLoaded(null);
          }}
        />
        Mieszaj zbiory jak playground klas: zamiana 20% zdań źródła ze zdaniami pozostałych artykułów, potem pozostałe miejsca B: 60% z reszty źródła, 20% z artykułu 1 następnego tematu jako −A i 20% z pozostałych zdań B.
      </label>
      <div className="play-actions">
        <Button disabled={!folder || !source || others.length === 0 || busy !== ""} onClick={() => compute()}>
          {busy === "liczę" ? "Liczę embeddingi…" : "Policz podobieństwa"}
        </Button>
        <Button disabled={!loaded || busy !== ""} onClick={merge}>
          {busy === "scalam" ? "Scalam…" : "Scal artykuł"}
        </Button>
      </div>
      {err ? <p className="note">{err}</p> : null}
      <section className="play-repeat" aria-labelledby="diverse-bench-title">
        <div className="play-repeat-head">
          <h3 id="diverse-bench-title">Benchmark na całości</h3>
          <p>
            Bazowo przechodzi przez wszystkie tematy. W każdym temacie źródłem jest wylosowany artykuł albo wskazany numer 1–5,
            a reszta artykułów tego tematu jest scalana przy obecnych progach.
            PDF zapisuje ustawienia, każdy temat, średnie i odczyt liczb do późniejszych wniosków.
          </p>
        </div>
        <div className="play-repeat-bar">
          <label className="play-field">
            <span>Liczba tematów</span>
            <input
              type="number"
              min={1}
              max={Math.max(1, topics.length)}
              value={topicCount || ""}
              onChange={(event) => setTopicCount(event.target.value === "" ? 0 : Number(event.target.value))}
            />
          </label>
          <label className="play-field">
            <span>Źródło</span>
            <select value={sourceMode} onChange={(event) => setSourceMode(event.target.value as SourceMode)}>
              <option value="random">Losuj</option>
              <option value="1">Artykuł 1</option>
              <option value="2">Artykuł 2</option>
              <option value="3">Artykuł 3</option>
              <option value="4">Artykuł 4</option>
              <option value="5">Artykuł 5</option>
            </select>
          </label>
          {sourceMode === "random" ? (
            <label className="play-field">
              <span>Seed</span>
              <input
                type="number"
                min={1}
                value={seed}
                onChange={(event) => setSeed(event.target.value === "" ? 1 : Number(event.target.value))}
              />
            </label>
          ) : null}
          <Button disabled={benchBusy || topics.length === 0} onClick={runBenchmark}>
            {benchBusy ? "Liczenie…" : "Uruchom benchmark"}
          </Button>
        </div>
        {benchNote ? <p className="play-repeat-note">{benchNote}</p> : null}
        {benchMeansState.length > 0 ? (
          <dl className="play-repeat-stats">
            {benchMeansState.map((item) => (
              <div key={item.label}>
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {benchNotesState.length > 0 ? (
          <ul className="play-notes">
            {benchNotesState.map((line) => <li key={line}>{line}</li>)}
          </ul>
        ) : null}
        {benchRows.length > 0 ? (
          <div className="play-scroll">
            <table className="grid summary play-bench-table">
              <caption>Wynik każdego tematu. Źródło jest numerem artykułu w tym temacie.</caption>
              <thead>
                <tr>
                  <th>Temat</th>
                  <th>Źródło</th>
                  <th>Mediana</th>
                  <th>Max</th>
                  <th>D</th>
                  <th>F</th>
                  <th>A</th>
                  <th>R</th>
                  <th>Zdania na końcu</th>
                </tr>
              </thead>
              <tbody>
                {benchRows.map((row) => (
                  <tr key={row.folder}>
                    <td title={row.sourceTitle}>{row.folder}</td>
                    <td>{row.sourceIndex}</td>
                    <td>{row.median.toFixed(3)}</td>
                    <td>{row.max.toFixed(3)}</td>
                    <td>{row.merge.D}</td>
                    <td>{row.merge.F}</td>
                    <td>{row.merge.A}</td>
                    <td>{row.merge.R}</td>
                    <td>{row.finalSentences}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
      {loaded ? (
        <>
          {loaded.mix ? (
            <p>
              {loaded.mixNegative
                ? "Zbiory są zmieszane jak w playgroundzie klas."
                : "Zbiory są zmieszane bez artykułu −A. Wagi 60/20/20 zostają, a puste miejsca −A nie dokładają zdań."}
              {loaded.negativeTitle ? ` Klasa −A pochodzi z artykułu „${loaded.negativeTitle}”.` : ""}
            </p>
          ) : null}
          <dl className="play-repeat-stats">
            <div><dt>Zdania źródła</dt><dd>{sourceSentences.length}</dd></div>
            <div><dt>Zdania pozostałych</dt><dd>{otherSentences.length}</dd></div>
            <div><dt>Najmniejsze podobieństwo</dt><dd>{flat.length ? Math.min(...flat).toFixed(3) : "—"}</dd></div>
            <div><dt>Mediana</dt><dd>{median(flat).toFixed(3)}</dd></div>
            <div><dt>Największe podobieństwo</dt><dd>{flat.length ? Math.max(...flat).toFixed(3) : "—"}</dd></div>
            <div><dt>Najlepsze dopasowania D / F / A / R</dt><dd>{counts.D} / {counts.F} / {counts.A} / {counts.R}</dd></div>
          </dl>
          <table className="grid summary">
            <caption>Ile par wpada do kolejnych dziesiątych skali od −1 do 1. Kliknij przedział, żeby zobaczyć pary.</caption>
            <thead>
              <tr>{bins.map((_, index) => (
                <th key={index}>
                  <button type="button" className={openBin === index ? "play-bin is-on" : "play-bin"} onClick={() => { setOpenBin(index); setBinShown(40); }}>
                    {(index / 10 - 1).toFixed(1)}
                  </button>
                </th>
              ))}</tr>
            </thead>
            <tbody>
              <tr>{bins.map((count, index) => (
                <td key={index}>
                  <button type="button" className={openBin === index ? "play-bin is-on" : "play-bin"} onClick={() => { setOpenBin(index); setBinShown(40); }}>
                    {count}
                  </button>
                </td>
              ))}</tr>
            </tbody>
          </table>
          {openBin !== null ? (
            <div className="play-scroll">
              <table className="grid summary">
                <caption>
                  Pary z przedziału {(openBin / 10 - 1).toFixed(1)}–{openBin === 19 ? "1.0" : ((openBin + 1) / 10 - 1).toFixed(1)}.
                  Pokazane {Math.min(binShown, binPairs.length)} z {binPairs.length}.
                </caption>
                <thead>
                  <tr><th>Wynik</th>{labeled ? <th>Etykieta</th> : null}<th>Źródło</th><th>Reszta</th></tr>
                </thead>
                <tbody>
                  {binPairs.slice(0, binShown).map((pair) => (
                    <tr key={`${pair.row}-${pair.column}`}>
                      <td>{pair.value.toFixed(4)}</td>
                      {labeled ? <td>{labelOf(pair.value, limits)}</td> : null}
                      <td>{sourceSentences[pair.row]?.text}</td>
                      <td>{otherSentences[pair.column]?.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {binShown < binPairs.length ? (
                <Button onClick={() => setBinShown((value) => value + 40)}>Pokaż kolejne pary</Button>
              ) : null}
            </div>
          ) : null}
          <details className="play-detail" onToggle={(event) => setMatrixOpen(event.currentTarget.open)}>
            <summary>Pełna macierz podobieństw</summary>
            <p>Wiersze to zdania źródła, kolumny to zdania pozostałych artykułów. Liczba w komórce to podobieństwo.</p>
            {matrixOpen ? (
              <div className="play-scroll">
                <table className="grid summary play-similarity">
                  <thead>
                    <tr>
                      <th>Źródło / reszta</th>
                      {otherSentences.map((sentence, column) => <th key={sentence.id} title={sentence.text}>{column + 1}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {sourceSentences.map((sentence, row) => (
                      <tr key={sentence.id}>
                        <th title={sentence.text}>{row + 1}</th>
                        {matrix[row].map((value, column) => (
                          <td key={otherSentences[column].id} className="play-cell" title={`${sentence.text} / ${otherSentences[column].text}`}>
                            {labeled ? <small>{labelOf(value, limits)}</small> : null}
                            {value.toFixed(2)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </details>
          <div className="play-scroll">
            <table className="grid summary">
              <caption>20 najwyższych podobieństw. Pełna macierz ma {sourceSentences.length} × {otherSentences.length} par.</caption>
              <thead>
                <tr><th>Wynik</th>{labeled ? <th>Etykieta</th> : null}<th>Źródło</th><th>Reszta</th></tr>
              </thead>
              <tbody>
                {strongest.map((pair) => (
                  <tr key={`${pair.row}-${pair.column}`}>
                    <td>{pair.value.toFixed(3)}</td>
                    {labeled ? <td>{labelOf(pair.value, limits)}</td> : null}
                    <td>{sourceSentences[pair.row]?.text}</td>
                    <td>{otherSentences[pair.column]?.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="play-actions">
            <Button onClick={() => setLabeled((value) => !value)}>{labeled ? "Ukryj etykiety" : "Pokaż etykiety"}</Button>
          </div>
        </>
      ) : <p className="play-empty">Wybierz dział, źródło i resztę, potem policz podobieństwa.</p>}
      {trace ? <DiverseProcess key={trace.frames.length} trace={trace} /> : null}
      {steps ? (
        <section className="play-card">
          <h3>Scalony artykuł</h3>
          <p>
            D {steps.filter((step) => step.label === "D").length},
            F {steps.filter((step) => step.label === "F").length},
            A {steps.filter((step) => step.label === "A").length},
            R {steps.filter((step) => step.label === "R").length}.
          </p>
          <ol className="play-diverse-doc">
            {documentText.map((text, index) => <li key={`${index}-${text.slice(0, 24)}`}>{text}</li>)}
          </ol>
          <div className="play-actions">
            <Button onClick={savePdf}>Zapisz artykuł PDF</Button>
          </div>
          {pdfNote ? <p className="play-repeat-note">{pdfNote}</p> : null}
        </section>
      ) : null}
    </div>
  );
}

const ACTION: Record<Label, string> = {
  D: "Duplikat",
  F: "Fuzja",
  A: "A",
  R: "Redundant",
};

function cut(value: number): string {
  return value.toFixed(3).replace("-", "−");
}

function updateNote(operation: Step, pendingLeft: number): string {
  if (pendingLeft === 0) return "Kolejka jest pusta. Nie zostało nic do przeliczenia.";
  if (operation.label === "D" || operation.label === "R") {
    return "Źródło bez zmian. Pozostałe zdania porównujemy ponownie z tym samym źródłem.";
  }
  return "Po zmianie źródła pozostałe zdania porównujemy od nowa z aktualnym źródłem.";
}

function DiverseProcess({ trace }: { trace: MergeTrace }) {
  const [cursor, setCursor] = useState(0);
  const [matrixOpen, setMatrixOpen] = useState(false);
  const last = trace.frames.length - 1;
  const index = Math.min(cursor, last);
  const frame = trace.frames[index];
  const operation = frame.operation;
  const finished = index === last && frame.pendingKeys.length === 0;
  const source = frame.sourceKeys.map((key) => trace.book[key]).filter(Boolean);
  const pending = frame.pendingKeys.map((key) => trace.book[key]).filter(Boolean);
  const nextPick = frame.queue[0];
  const changedId = operation?.label === "F" ? operation.targetId : operation?.label === "A" ? operation.id : null;
  const live = useMemo(() => {
    if (!matrixOpen) return [];
    return source.map((row) => pending.map((column) => {
      const sim = sentenceScore(row, column, trace.context);
      return { sim, label: labelOf(sim, trace.limits) };
    }));
  }, [matrixOpen, source, pending, trace]);

  return (
    <section className="play-card" aria-labelledby="diverse-process-title">
      <header className="play-heading">
        <h2 id="diverse-process-title">Scalanie krok po kroku</h2>
        <p className="play-status">
          {index === 0 ? "Przed scalaniem" : finished ? "Scalanie skończone" : `Krok ${index} z ${last}`}
          {" "}
          <span>{frame.pendingKeys.length === 0 ? "kolejka pusta" : `w kolejce ${frame.pendingKeys.length}`}</span>
        </p>
      </header>
      <dl className="play-metrics">
        <div>
          <dt>Porównania na starcie</dt>
          <dd>{frame.comparisons}</dd>
        </div>
        <div>
          <dt>Porównania przy aktualizacji</dt>
          <dd>{frame.updatedComparisons}</dd>
        </div>
        <div>
          <dt>Zdania w źródle</dt>
          <dd>{source.length}</dd>
        </div>
      </dl>
      <div className="play-actions">
        <Button disabled={index === 0} onClick={() => setCursor((current) => Math.max(0, current - 1))}>Wstecz</Button>
        <Button disabled={index >= last} onClick={() => setCursor((current) => Math.min(last, current + 1))}>Dalej</Button>
        <Button disabled={index >= last} onClick={() => setCursor(last)}>Do końca</Button>
      </div>
      <div className="play-trace-layout">
        <aside className="play-trace-history">
          <h3>Historia</h3>
          <ol>
            <li>
              <button type="button" aria-current={index === 0 ? "step" : undefined} onClick={() => setCursor(0)}>
                Stan początkowy
              </button>
            </li>
            {trace.frames.slice(1).map((item, step) => (
              <li key={`${item.operation?.id ?? step}-${step}`}>
                <button
                  type="button"
                  aria-current={index === step + 1 ? "step" : undefined}
                  onClick={() => setCursor(step + 1)}
                >
                  {step + 1}. {item.operation?.label} {item.operation ? cut(item.operation.sim) : ""} · {item.operation?.id}
                  {item.operation?.targetId ? ` → ${item.operation.targetId}` : ""}
                </button>
              </li>
            ))}
          </ol>
        </aside>
        <div className="play-trace-document">
          {operation ? (
            <div className="play-decision">
              <div className="play-decision-heading">
                <h3>{ACTION[operation.label]}</h3>
                <span>
                  {operation.id}
                  {" · "}
                  podobieństwo {cut(operation.sim)}
                  {operation.targetId ? ` · cel ${operation.targetId}` : ""}
                </span>
              </div>
              <dl className="play-operation-facts">
                <div>
                  <dt>Przychodzące</dt>
                  <dd>{operation.incoming}</dd>
                </div>
                <div>
                  <dt>Cel</dt>
                  <dd>{operation.target ?? "brak dopasowania"}</dd>
                </div>
                <div>
                  <dt>Wynik</dt>
                  <dd>{operation.result ?? (operation.label === "D" ? "usunięte z kolejki" : "odrzucone")}</dd>
                </div>
              </dl>
              <p className="play-update-note">{updateNote(operation, frame.pendingKeys.length)}</p>
            </div>
          ) : (
            <div className="play-decision">
              <div className="play-decision-heading">
                <h3>Stan początkowy</h3>
                <span>{frame.pendingKeys.length === 0 ? "brak zdań do scalenia" : `${frame.pendingKeys.length} zdań w kolejce`}</span>
              </div>
              <p className="play-update-note">
                Kolejka wybiera najpierw D, potem F, A i na końcu R. W tej samej klasie wygrywa większe podobieństwo.
              </p>
            </div>
          )}
          <div className="play-scroll">
            <table className="grid summary play-source">
              <caption>Źródło {index === 0 ? "przed scalaniem" : "po tym kroku"}</caption>
              <thead>
                <tr>
                  <th>Zdanie</th>
                  <th>Tekst</th>
                </tr>
              </thead>
              <tbody>
                {source.map((sentence) => (
                  <tr key={sentence.id} className={sentence.id === changedId ? "play-changed-row" : undefined}>
                    <th>{sentence.id}</th>
                    <td>{sentence.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="play-detail" onToggle={(event) => setMatrixOpen(event.currentTarget.open)}>
            <summary>Tabela podobieństw w tym kroku</summary>
            {pending.length === 0 ? (
              <p>Kolejka jest pusta. Nie ma już zdań do porównania ze źródłem.</p>
            ) : matrixOpen ? (
              <div className="play-scroll">
                <table className="grid summary play-similarity">
                  <caption>Wiersze to aktualne źródło, kolumny to zdania jeszcze w kolejce.</caption>
                  <thead>
                    <tr>
                      <th>Y / X</th>
                      {pending.map((sentence) => <th key={sentence.id} title={sentence.text}>{sentence.id}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {source.map((sentence, row) => (
                      <tr key={sentence.id} className={sentence.id === changedId ? "play-changed-row" : undefined}>
                        <th title={sentence.text}>{sentence.id}</th>
                        {live[row]?.map((cell, column) => {
                          const waiting = pending[column];
                          const chosen = nextPick?.id === waiting.id && nextPick.target === sentence.id;
                          return (
                            <td key={waiting.id} className={chosen ? "play-cell play-next-cell" : "play-cell"}>
                              <small>{cell.label}</small>
                              {cut(cell.sim)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </details>
          {frame.queue.length > 0 ? (
            <div className="play-heap-panel">
              <h4>Kolejka</h4>
              <p className="play-muted">Następna operacja jest pierwsza. Kolumny: miejsce, zdanie, podobieństwo, etykieta, cel.</p>
              <div className="play-heap-scroll">
                <ol className="play-heap">
                  {frame.queue.map((item, place) => (
                    <li key={item.id} className={place === 0 ? "chosen" : undefined}>
                      <span>{place + 1}</span>
                      <span>{item.id}</span>
                      <span>{cut(item.sim)}</span>
                      <span>{item.label}</span>
                      <span>{item.target ?? "—"}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
