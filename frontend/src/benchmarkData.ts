export const LABELS = ["duplicate", "fusion", "new", "delete"] as const;
export type Label = typeof LABELS[number];
export type Window = { index: number; previous: string | null; leading: string; next: string | null };
export type Pair = { pair_id: string; source: Window; other: Window; [key: string]: unknown };
export type Annotation = { label: Label | null; uncertain: boolean; notes: string };
export type Session = {
  schema_version: 1;
  name: string;
  prompt: string;
  pairs: Pair[];
  annotations: Record<string, Annotation>;
  index: number;
};

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function validWindow(value: unknown): value is Window {
  return object(value) && Number.isInteger(value.index) && typeof value.leading === "string"
    && (value.previous === null || typeof value.previous === "string")
    && (value.next === null || typeof value.next === "string");
}

export function parseSession(value: unknown, name = "benchmark"): Session {
  const data = Array.isArray(value) ? { pairs: value } : value;
  if (!object(data) || !Array.isArray(data.pairs) || !data.pairs.length) {
    throw new Error("Plik musi zawierać niepustą listę par.");
  }
  const ids = new Set<string>();
  const pairs = data.pairs.map((pair): Pair => {
    if (!object(pair) || typeof pair.pair_id !== "string" || !pair.pair_id
      || ids.has(pair.pair_id) || !validWindow(pair.source) || !validWindow(pair.other)) {
      throw new Error("Niepoprawna para, kontekst lub powtórzony pair_id.");
    }
    ids.add(pair.pair_id);
    return pair as Pair;
  });
  if (data.annotations !== undefined && !object(data.annotations)) throw new Error("Niepoprawne oznaczenia.");
  const annotations = Object.fromEntries(Object.entries(data.annotations ?? {}).map(([id, entry]) => {
    if (!ids.has(id) || !object(entry)
      || (entry.label !== null && !LABELS.includes(entry.label as Label))
      || typeof entry.uncertain !== "boolean" || typeof entry.notes !== "string") {
      throw new Error("Niepoprawna etykieta lub oznaczenie dla nieznanej pary.");
    }
    return [id, { label: entry.label, uncertain: entry.uncertain, notes: entry.notes } as Annotation];
  }));
  return {
    schema_version: 1, name: typeof data.name === "string" ? data.name : name,
    prompt: typeof data.prompt === "string" ? data.prompt : "",
    pairs, annotations,
    index: typeof data.index === "number" && Number.isInteger(data.index)
      ? Math.max(0, Math.min(data.index, pairs.length - 1)) : 0,
  };
}

export function parseFile(text: string, name: string): Session {
  const clean = text.replace(/^\uFEFF/, "").trim();
  if (!clean) throw new Error("Plik jest pusty.");
  if (name.toLowerCase().endsWith(".jsonl")) {
    return parseSession(clean.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line)), name);
  }
  return parseSession(JSON.parse(clean), name);
}

export const blankAnnotation = (): Annotation => ({ label: null, uncertain: false, notes: "" });

export function exportCsv(session: Session): string {
  const columns = ["pair_id", "topic_id", "source_file", "other_file", "source_index", "other_index",
    "source_prev", "source_lead", "source_next", "other_prev", "other_lead", "other_next",
    "label", "uncertain", "notes"];
  const rows = session.pairs.map(pair => {
    const a = session.annotations[pair.pair_id] ?? blankAnnotation();
    return [pair.pair_id, pair.topic_id, pair.source_file, pair.file, pair.source.index, pair.other.index,
      pair.source.previous, pair.source.leading, pair.source.next,
      pair.other.previous, pair.other.leading, pair.other.next,
      a.label, a.uncertain ? "yes" : "", a.notes];
  });
  const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  return "\uFEFF" + [columns, ...rows].map(row => row.map(escape).join(";")).join("\r\n");
}
