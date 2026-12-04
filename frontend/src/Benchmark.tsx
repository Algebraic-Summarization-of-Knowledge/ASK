import { useEffect, useState } from "react";
import { LABELS, blankAnnotation, exportCsv, parseFile, parseSession,
  type Annotation, type Session, type Window as ContextWindow } from "./benchmarkData";

const STORAGE_KEY = "ask-benchmark-v1";

function Context({ title, window }: { title: string; window: ContextWindow }) {
  return (
    <article className="benchmark-context">
      <h3>{title}</h3>
      <div><small>prev · kontekst</small><p>{window.previous ?? "Brak poprzedniego zdania."}</p></div>
      <div className="benchmark-lead"><small>lead · zdanie oceniane</small><p>{window.leading}</p></div>
      <div><small>next · kontekst</small><p>{window.next ?? "Brak następnego zdania."}</p></div>
    </article>
  );
}

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Benchmark({ hidden = false }: { hidden?: boolean }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [saveStatus, setSaveStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setSession(parseSession(JSON.parse(saved)));
    } catch {
      setError("Nie udało się odtworzyć zapisu. Możesz wczytać wyeksportowany JSON.");
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || !session) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      setSaveStatus("Zapisano w tej przeglądarce. Eksport JSON tworzy kopię do wznowienia pracy.");
    } catch {
      setSaveStatus("Nie udało się zapisać postępu w przeglądarce. Pobierz JSON przed zamknięciem strony.");
    }
  }, [session, ready]);

  const pair = session?.pairs[session.index];
  const annotation = pair && session ? session.annotations[pair.pair_id] ?? blankAnnotation() : blankAnnotation();
  const completed = session?.pairs.filter(p => session.annotations[p.pair_id]?.label).length ?? 0;
  const uncertain = session?.pairs.filter(p => session.annotations[p.pair_id]?.uncertain).length ?? 0;
  const matches = (index: number) => {
    if (!session) return false;
    const a = session.annotations[session.pairs[index].pair_id];
    return filter === "all" || (filter === "unlabeled" ? !a?.label : !!a?.uncertain);
  };
  const previous = session ? session.pairs.map((_, i) => i).filter(i => i < session.index && matches(i)).pop() : undefined;
  const next = session ? session.pairs.findIndex((_, i) => i > session.index && matches(i)) : -1;

  function update(patch: Partial<Annotation>) {
    setSession(current => {
      if (!current) return current;
      const id = current.pairs[current.index].pair_id;
      return { ...current, annotations: { ...current.annotations,
        [id]: { ...(current.annotations[id] ?? blankAnnotation()), ...patch } } };
    });
  }

  function go(index: number) {
    setSession(current => current ? { ...current, index } : current);
  }

  useEffect(() => {
    if (hidden || !session) return;
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable=true]")) return;
      const index = ["1", "2", "3", "4"].indexOf(event.key);
      if (index >= 0) { event.preventDefault(); update({ label: LABELS[index] }); }
      if (event.key === "ArrowLeft" && previous !== undefined) { event.preventDefault(); go(previous); }
      if (event.key === "ArrowRight" && next >= 0) { event.preventDefault(); go(next); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function replaceSession(incoming: Session) {
    if (session && Object.keys(session.annotations).length
      && !window.confirm("Wczytanie pliku zastąpi bieżącą sesję. Czy masz już jej kopię JSON i chcesz kontynuować?")) return;
    setSession(incoming);
    setFilter("all");
    setError("");
  }

  async function loadPilot() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/benchmark");
      const data = await response.json();
      if (!response.ok || data.error) throw new Error(data.error ?? "Błąd wczytywania.");
      replaceSession(parseSession(data));
    } catch (err) {
      setError(`${err instanceof Error ? err.message : "Błąd wczytywania."} Uruchom backend lub wczytaj pairs.jsonl z dysku.`);
    } finally { setBusy(false); }
  }

  async function importFile(file: File) {
    setBusy(true);
    try { replaceSession(parseFile(await file.text(), file.name)); }
    catch (err) { setError(err instanceof Error ? err.message : "Niepoprawny plik."); }
    finally { setBusy(false); }
  }

  return (
    <section className="panel wide benchmark" hidden={hidden} aria-labelledby="benchmark-title">
      <header className="research-intro">
        <h2 id="benchmark-title">Oznaczanie benchmarku</h2>
        <p>Oceniasz OTHER względem SOURCE. Klasyfikuj lead; prev i next pomagają zrozumieć kontekst.</p>
        <p>Pracujesz jako jedna anotatorka. Twoje etykiety posłużą do porównania modeli.</p>
      </header>
      <div className="actions">
        <button className="btn" disabled={busy || !ready} onClick={loadPilot}>{busy ? "Wczytywanie…" : "Wczytaj losowy pilotaż — 100 par"}</button>
        <label className="file-box">Wczytaj JSONL / kopię JSON
          <input type="file" accept=".jsonl,.json" disabled={busy || !ready} onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importFile(file);
          }} />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      {!session && <p>Wczytaj losowy pilotaż albo wybierz benchmarks/pilot_100/pairs.jsonl. Zestaw obejmuje 10 folderów tematycznych, po 10 par. Model nie podpowiada etykiet.</p>}
      {session && pair && <>
        <div className="benchmark-toolbar">
          <p aria-live="polite"><strong>{completed} / {session.pairs.length} oznaczonych</strong> · {uncertain} do sprawdzenia</p>
          <progress value={completed} max={session.pairs.length} aria-label="Postęp oznaczania" />
          <label>Widok <select value={filter} onChange={event => {
            const value = event.target.value;
            setFilter(value);
            const index = session.pairs.findIndex(p => value === "all" || (value === "unlabeled"
              ? !session.annotations[p.pair_id]?.label : session.annotations[p.pair_id]?.uncertain));
            if (index >= 0) go(index);
          }}>
            <option value="all">Wszystkie</option><option value="unlabeled">Bez etykiety</option><option value="uncertain">Do sprawdzenia</option>
          </select></label>
          <label>Para <select value={session.index} onChange={event => go(Number(event.target.value))}>
            {session.pairs.map((p, index) => <option key={p.pair_id} value={index}>
              {index + 1}. {p.pair_id}{session.annotations[p.pair_id]?.label ? ` · ${session.annotations[p.pair_id].label}` : ""}{session.annotations[p.pair_id]?.uncertain ? " (?)" : ""}
            </option>)}
          </select></label>
        </div>
        {!session.pairs.some((_, i) => matches(i)) && <p role="status">Brak par dla wybranego filtra. Wyświetlana para pozostaje dostępna do edycji.</p>}
        <p className="benchmark-meta">Zestaw: {session.name} · Para {session.index + 1} / {session.pairs.length} · {pair.pair_id}</p>
        <div className="benchmark-columns">
          <Context title="SOURCE" window={pair.source} />
          <Context title="OTHER" window={pair.other} />
        </div>
        <div className="benchmark-labels" role="group" aria-label="Etykieta referencyjna">
          {LABELS.map((label, i) => <button key={label} className={`btn${annotation.label === label ? " active" : ""}`}
            aria-pressed={annotation.label === label} onClick={() => update({ label })}>{i + 1} · {label}</button>)}
        </div>
        <div className="benchmark-notes">
          <label><input type="checkbox" checked={annotation.uncertain} onChange={event => update({ uncertain: event.target.checked })} /> Mam wątpliwości — wróć do tej pary</label>
          <label htmlFor="benchmark-notes">Uzasadnienie / uwagi</label>
          <textarea id="benchmark-notes" rows={3} value={annotation.notes} onChange={event => update({ notes: event.target.value })} />
          <button className="btn" disabled={!annotation.label} onClick={() => update({ label: null })}>Usuń etykietę tej pary</button>
        </div>
        <div className="actions">
          <button className="btn" disabled={previous === undefined} onClick={() => previous !== undefined && go(previous)}>← Poprzednia</button>
          <button className="btn" disabled={next < 0} onClick={() => go(next)}>Następna →</button>
          <button className="btn" disabled={completed === session.pairs.length} onClick={() => {
            const index = session.pairs.findIndex((p, i) => i > session.index && !session.annotations[p.pair_id]?.label);
            go(index >= 0 ? index : session.pairs.findIndex(p => !session.annotations[p.pair_id]?.label));
          }}>Następna bez etykiety</button>
        </div>
        <p className="benchmark-meta">Skróty: 1–4 wybierają etykietę, strzałki zmieniają parę. Wybór etykiety nie przełącza pary.</p>
        {session.prompt && <details className="benchmark-instructions"><summary>Pełne zasady z judge.py (angielski prompt)</summary><pre className="block">{session.prompt}</pre></details>}
        {!session.prompt && <p>Zasady klasyfikacji znajdziesz w INSTRUCTIONS.md obok pliku z parami lub backend/judge.py.</p>}
        <div className="actions">
          <button className="btn" onClick={() => download("benchmark_annotations.json", JSON.stringify({ ...session,
            annotator_count: 1, exported_at: new Date().toISOString() }, null, 2), "application/json;charset=utf-8")}>Pobierz JSON — kopia do wznowienia</button>
          <button className="btn" onClick={() => download("benchmark_annotations.csv", exportCsv(session), "text/csv;charset=utf-8")}>Pobierz CSV — etykiety i uwagi</button>
        </div>
        <p role="status" className="benchmark-meta">{saveStatus} Pliki A i B na dysku nie są nadpisywane.</p>
      </>}
    </section>
  );
}
