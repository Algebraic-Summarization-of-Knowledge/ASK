import { useState } from "react";
import Button from "./components/Button";
import Checkbox from "./components/Checkbox";
import PlaySettingsForm from "./PlaySettingsForm";
import {
  BENCHMARK_METRICS,
  PLAY_DEFAULTS,
  SCORE_MODES,
  runBenchmark,
  type BenchReport,
  type DirectedInject,
  type MetricId,
  type PlaySettings,
} from "./playgroundModel";

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function listed(values: string[]): string {
  return values.length > 0 ? values.join(", ") : "brak";
}

function countNoun(count: number): string {
  const n = Math.abs(Math.round(Number.isFinite(count) ? count : 0));
  if (n === 1) return "1 fakt";
  const teen = n % 100;
  if (n % 10 >= 2 && n % 10 <= 4 && (teen < 12 || teen > 14)) return `${n} fakty`;
  return `${n} faktów`;
}

function injectText(directed: DirectedInject | null): string {
  if (!directed) return "P wstrzyknięcia z ustawień tej strony. Zero wyłącza kopiowanie danego artykułu.";
  return `A do B: ${countNoun(directed.aToB)}. B do A: ${countNoun(directed.bToA)}. Szum i pozostałe artykuły nie są wtedy kopiowane.`;
}

export default function PlayBenchmark({ hidden = false }: { hidden?: boolean }) {
  const [settings, setSettings] = useState<PlaySettings>(PLAY_DEFAULTS);
  const [runs, setRuns] = useState(20);
  const [metric, setMetric] = useState<MetricId>("coverage");
  const [byCount, setByCount] = useState(false);
  const [aToB, setAToB] = useState(2);
  const [bToA, setBToA] = useState(2);
  const [report, setReport] = useState<BenchReport | null>(null);
  const [pdfNote, setPdfNote] = useState("");
  const chosen = BENCHMARK_METRICS.find((item) => item.id === metric) ?? BENCHMARK_METRICS[0];
  const mode = SCORE_MODES.find((item) => item.id === settings.scoreMode);

  function generate() {
    setPdfNote("");
    setReport(runBenchmark(settings, {
      runs,
      metric,
      directed: byCount ? { aToB, bToA } : null,
    }));
  }

  async function savePdf() {
    if (!report) return;
    setPdfNote("Zapisuję PDF…");
    const goal = BENCHMARK_METRICS.find((item) => item.id === report.metric);
    try {
      const response = await fetch("/api/benchmark-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          metric: goal?.label ?? report.metric,
          formula: goal?.formula ?? "",
          runs: report.runs,
          scoreMode: mode?.label ?? settings.scoreMode,
          inject: injectText(report.directed),
          metrics: BENCHMARK_METRICS.map((item) => ({
            id: item.id,
            label: item.label,
            about: item.about,
            mean: report.means[item.id],
            goal: item.id === report.metric,
          })),
          examples: report.examples,
        }),
      });
      if (!response.ok || !response.headers.get("content-type")?.includes("pdf")) {
        const data = await response.json().catch(() => ({}));
        setPdfNote(typeof data.error === "string" ? data.error : "Nie udało się zapisać PDF.");
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "ask-benchmark.pdf";
      link.click();
      URL.revokeObjectURL(url);
      setPdfNote("PDF pobrany. Kopia jest w reports/benchmark.");
    } catch {
      setPdfNote("Brak połączenia z API. PDF nie został zapisany.");
    }
  }

  return (
    <section className="panel wide playground" hidden={hidden}>
      <header className="play-heading">
        <h2>Benchmark</h2>
        <p>
          Osobne ustawienia, niezależne od playgroundu. Każdy przykład losuje wagi faktów od nowa,
          a łączy je wybrany tu algorytm{mode ? ` (${mode.label})` : ""}.
        </p>
      </header>
      <section className="play-card" aria-labelledby="bench-settings-title">
        <header className="play-heading">
          <h2 id="bench-settings-title">Ustawienia</h2>
        </header>
        <PlaySettingsForm
          settings={settings}
          onChange={setSettings}
          hideInject={byCount}
          scoreNote="Ten sposób łączenia jest używany w każdym przykładzie. Zmiana nie rusza playgroundu."
        />
        <fieldset className="play-fieldset">
          <legend>Przebieg</legend>
          <div className="play-fields">
            <label className="play-field">
              <span>Liczba przykładów</span>
              <input
                type="number"
                min={1}
                max={200}
                value={runs}
                onChange={(event) => setRuns(event.target.value === "" ? 1 : Number(event.target.value))}
              />
            </label>
            <label className="play-field">
              <span>Metryka</span>
              <select value={metric} onChange={(event) => setMetric(event.target.value as MetricId)}>
                {BENCHMARK_METRICS.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </label>
            {byCount ? (
              <>
                <label className="play-field">
                  <span>A do B</span>
                  <input
                    type="number"
                    min={0}
                    value={aToB}
                    onChange={(event) => setAToB(event.target.value === "" ? 0 : Number(event.target.value))}
                  />
                </label>
                <label className="play-field">
                  <span>B do A</span>
                  <input
                    type="number"
                    min={0}
                    value={bToA}
                    onChange={(event) => setBToA(event.target.value === "" ? 0 : Number(event.target.value))}
                  />
                </label>
              </>
            ) : null}
          </div>
          <Checkbox
            checked={byCount}
            label="Liczba faktów A do B i B do A zamiast P"
            onChange={() => setByCount((current) => !current)}
          />
          <p>{chosen.about}</p>
          {byCount ? <p>A do B kopiuje fakty źródła do B. B do A kopiuje fakty B do źródła. Oryginał zostaje. Szum nie jest wtedy kopiowany.</p> : null}
        </fieldset>
        <div className="play-actions">
          <Button onClick={generate}>Generuj benchmark</Button>
        </div>
      </section>
      {report ? (
        <section className="play-card" aria-labelledby="bench-result-title">
          <header className="play-heading">
            <h2 id="bench-result-title">Wynik</h2>
          </header>
          <p className="play-status">
            {BENCHMARK_METRICS.find((item) => item.id === report.metric)?.label}
            {" "}
            <span>{percent(report.means[report.metric])} na {report.runs} przykładach</span>
          </p>
          <table className="grid summary">
            <caption>Średnia po przykładach. Wiersz metryki celu jest pogrubiony.</caption>
            <thead>
              <tr>
                <th>Metryka</th>
                <th>Średnia</th>
              </tr>
            </thead>
            <tbody>
              {BENCHMARK_METRICS.map((item) => (
                <tr key={item.id} className={item.id === report.metric ? "play-goal" : undefined}>
                  <th>{item.label}</th>
                  <td>{percent(report.means[item.id])}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <details className="play-detail">
            <summary>Przykłady ({report.examples.length})</summary>
            {report.examples.map((example) => (
              <article className="play-example" key={example.index}>
                <h3>Przykład {example.index}</h3>
                <ul>
                  {BENCHMARK_METRICS.map((item) => (
                    <li key={item.id}>{item.label}: {percent(example.scores[item.id])}</li>
                  ))}
                </ul>
                <p>Brakujące nowe fakty: {listed(example.missing)}</p>
                <p>Szum w dokumencie: {listed(example.noise)}</p>
                <p>Skopiowane duplikaty: {listed(example.copied)}</p>
                <p>Podzbiory: {listed(example.redundant)}</p>
                <p>Dokument końcowy: {listed(example.document)}</p>
              </article>
            ))}
          </details>
          <div className="play-actions">
            <Button onClick={savePdf}>Pobierz PDF</Button>
            {pdfNote ? <p>{pdfNote}</p> : null}
          </div>
        </section>
      ) : null}
    </section>
  );
}
