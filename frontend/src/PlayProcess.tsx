import { useMemo, useState } from "react";
import Button from "./components/Button";
import {
  comparePlayCandidates,
  createPlayEngine,
  labelSimilarity,
  scorePlaySentences,
  type BuiltSentence,
  type PlayEngineView,
  type PlayLabel,
  type PlayOperation,
  type PlayWorld,
} from "./playgroundModel";

const NO_ADDED = new Set<string>();

const ACTION: Record<PlayLabel, string> = {
  D: "Duplikat",
  F: "Fuzja",
  A: "Add",
  R: "Redundant",
};

function cut(value: number): string {
  return value.toFixed(2).replace("-", "−");
}

function framesOf(world: PlayWorld): PlayEngineView[] {
  const engine = createPlayEngine(world);
  const frames = [engine.snapshot()];
  const limit = world.columnSentences.length;
  while (!frames[frames.length - 1].done && frames.length <= limit) {
    const next = engine.step();
    if (next.log.length === frames[frames.length - 1].log.length) break;
    frames.push(next);
  }
  return frames;
}

function changedRowId(operation: PlayOperation): string | null {
  if (operation.label === "F") return operation.target;
  if (operation.label === "A") return operation.id;
  return null;
}

function addedFactIds(operation: PlayOperation): Set<string> {
  if (!operation.result) return new Set();
  const before = new Set((operation.targetBefore ?? "").split(" + ").filter(Boolean));
  return new Set(operation.result.split(" + ").filter((id) => id && !before.has(id)));
}

function updateNote(operation: PlayOperation): string {
  if (operation.label === "D" || operation.label === "R") {
    return "Źródło bez zmian. Zapisane podobieństwa zostają.";
  }
  if (operation.comparisons === 0) {
    return "Ostatnie zdanie w kolejce. Nie zostało nic do przeliczenia.";
  }
  const row = operation.label === "F" ? "zmieniony wiersz" : "nowe zdanie";
  const rest = operation.comparisons === 1 ? "1 pozostałego zdania" : `${operation.comparisons} pozostałych zdań`;
  return `Policzono od nowa tylko ${row} względem ${rest}.`;
}

function FactLine({ sentence, added }: { sentence: BuiltSentence; added: Set<string> }) {
  return sentence.facts.map((fact, index) => (
    <span key={`${fact.id}-${index}`}>
      {index > 0 ? " + " : null}
      {added.has(fact.id) ? <span className="play-added-fact">{fact.id}</span> : fact.id}
    </span>
  ));
}

export default function PlayProcess({ world }: { world: PlayWorld }) {
  const frames = useMemo(() => framesOf(world), [world]);
  const [cursor, setCursor] = useState(0);
  const last = frames.length - 1;
  const index = Math.min(cursor, last);
  const frame = frames[index];
  const log = frames[last].log;
  const operation = index > 0 ? frame.log[index - 1] : null;
  const changedId = operation ? changedRowId(operation) : null;
  const added = operation ? addedFactIds(operation) : new Set<string>();
  const queue = [...frame.heap].sort(comparePlayCandidates);
  const finished = frame.done && index === last;
  const nextPick = queue[0];
  const live = useMemo(() => frame.source.map((row) => frame.pending.map((column) => {
    const sim = scorePlaySentences(world, row, column);
    return { sim, label: labelSimilarity(sim, world.settings) };
  })), [frame, world]);

  return (
    <section className="play-card" aria-labelledby="play-process-title">
      <header className="play-heading">
        <h2 id="play-process-title">3. Scalanie</h2>
        <p className="play-status">
          {index === 0 ? "Przed scalaniem" : finished ? "Scalanie skończone" : `Krok ${index} z ${last}`}
          {" "}
          <span>{frame.pending.length === 0 ? "kolejka pusta" : `w kolejce ${frame.pending.length}`}</span>
        </p>
      </header>
      <dl className="play-metrics">
        <div>
          <dt>Porównania na starcie</dt>
          <dd>{frame.initialComparisons}</dd>
        </div>
        <div>
          <dt>Porównania przy aktualizacji</dt>
          <dd>{frame.updatedComparisons}</dd>
        </div>
        <div>
          <dt>Zdania w źródle</dt>
          <dd>{frame.source.length}</dd>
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
            {log.map((item, step) => (
              <li key={`${item.id}-${step}`}>
                <button
                  type="button"
                  aria-current={index === step + 1 ? "step" : undefined}
                  onClick={() => setCursor(step + 1)}
                >
                  {step + 1}. {item.label} {cut(item.sim)} · {item.id}
                  {item.target ? ` → ${item.target}` : ""}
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
                  {operation.target ? ` · cel ${operation.target}` : ""}
                </span>
              </div>
              <dl className="play-operation-facts">
                <div>
                  <dt>Przychodzące</dt>
                  <dd>{operation.incoming}</dd>
                </div>
                <div>
                  <dt>Cel</dt>
                  <dd>{operation.targetBefore ?? "brak dopasowania"}</dd>
                </div>
                <div>
                  <dt>Wynik</dt>
                  <dd>{operation.result ?? (operation.label === "D" ? "usunięte z kolejki" : "odrzucone")}</dd>
                </div>
              </dl>
              <p className="play-update-note">{updateNote(operation)}</p>
            </div>
          ) : (
            <div className="play-decision">
              <div className="play-decision-heading">
                <h3>Stan początkowy</h3>
                <span>{frame.pending.length === 0 ? "brak zdań do scalenia" : `${frame.pending.length} zdań w kolejce`}</span>
              </div>
              <p className="play-update-note">
                Kopiec wybiera najpierw D, potem F, Add i na końcu R. W tej samej klasie wygrywa większe podobieństwo.
              </p>
            </div>
          )}
          <table className="grid summary play-source">
            <caption>Źródło {index === 0 ? "przed scalaniem" : "po tym kroku"}</caption>
            <thead>
              <tr>
                <th>Zdanie</th>
                <th>{world.settings.sentenceUnits ? "Zdanie klasy" : "Fakty"}</th>
              </tr>
            </thead>
            <tbody>
              {frame.source.map((sentence) => {
                const changed = sentence.id === changedId;
                return (
                  <tr key={sentence.id} className={changed ? "play-changed-row" : undefined}>
                    <th>{sentence.id}</th>
                    <td>
                      <FactLine sentence={sentence} added={changed ? added : NO_ADDED} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <details className="play-detail">
            <summary>Tabela podobieństw w tym kroku</summary>
            {frame.pending.length === 0 ? (
              <p>Kolejka jest pusta. Nie ma już zdań do porównania ze źródłem.</p>
            ) : (
              <div className="play-scroll">
                <table className="grid summary play-similarity">
                  <caption>Wiersze to aktualne źródło, kolumny to zdania jeszcze w kolejce.</caption>
                  <thead>
                    <tr>
                      <th>Y / X</th>
                      {frame.pending.map((sentence) => <th key={sentence.id}>{sentence.text}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {frame.source.map((sentence, row) => (
                      <tr key={sentence.id} className={sentence.id === changedId ? "play-changed-row" : undefined}>
                        <th>{sentence.text}</th>
                        {live[row].map((cell, column) => {
                          const pending = frame.pending[column];
                          const chosen = nextPick?.id === pending.id && nextPick.target === sentence.id;
                          return (
                            <td key={pending.id} className={chosen ? "play-cell play-next-cell" : "play-cell"}>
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
            )}
          </details>
          {queue.length > 0 ? (
            <div className="play-heap-panel">
              <h4>Kolejka</h4>
              <p className="play-muted">Następna operacja jest pierwsza. Kolumny: miejsce, zdanie, podobieństwo, etykieta, cel.</p>
              <div className="play-heap-scroll">
                <ol className="play-heap">
                  {queue.map((item, place) => (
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
