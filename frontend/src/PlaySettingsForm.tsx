import { useState } from "react";
import Button from "./components/Button";
import Checkbox from "./components/Checkbox";
import {
  CLASS_PLAY_DEFAULTS,
  SCORE_MODES,
  balanceClassMix,
  classBandPreview,
  classCrossPreview,
  intraClass,
  nextArticleId,
  type DocSetup,
  type PlaySettings,
  type ScoreMode,
} from "./playgroundModel";

const DECISION_RANGES: { label: string; from: keyof PlaySettings; to: keyof PlaySettings }[] = [
  { label: "Duplikat D", from: "duplicateFrom", to: "duplicateTo" },
  { label: "Fuzja F", from: "fusionFrom", to: "fusionTo" },
  { label: "Add A", from: "addFrom", to: "addTo" },
  { label: "Redundant R", from: "rejectFrom", to: "rejectTo" },
];

function Field({
  label,
  value,
  step = 1,
  min,
  max,
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label className="play-field">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        disabled={disabled}
        value={Number.isFinite(value) ? value : 0}
        onChange={(event) => onChange(event.target.value === "" ? 0 : Number(event.target.value))}
      />
    </label>
  );
}

function articleTitle(id: string): string {
  if (id === "A") return "A · źródło";
  return `${id} · artykuł`;
}

function RelationTable({
  summary,
  caption,
  corner,
  rowPrefix,
  columnPrefix,
  rowCount,
  columnCount,
  valueAt,
}: {
  summary: string;
  caption: string;
  corner: string;
  rowPrefix: string;
  columnPrefix: string;
  rowCount: number;
  columnCount: number;
  valueAt: (row: number, column: number) => number;
}) {
  const [open, setOpen] = useState(false);
  const rows = Math.max(1, Math.round(rowCount) || 1);
  const columns = Math.max(1, Math.round(columnCount) || 1);
  const rowIds = Array.from({ length: rows }, (_, index) => index + 1);
  const columnIds = Array.from({ length: columns }, (_, index) => index + 1);
  return (
    <details
      className="play-detail"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{summary}</summary>
      <p>{caption}</p>
      {open ? (
        <div className="play-scroll">
          <table className="grid summary play-similarity play-relation">
            <thead>
              <tr>
                <th>{corner}</th>
                {columnIds.map((id) => <th key={id}>{columnPrefix}{id}</th>)}
              </tr>
            </thead>
            <tbody>
              {rowIds.map((row) => (
                <tr key={row}>
                  <th>{rowPrefix}{row}</th>
                  {columnIds.map((column) => (
                    <td key={column} className="play-cell play-relation-cell">
                      {valueAt(row - 1, column - 1).toFixed(2).replace("-", "−")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </details>
  );
}

export default function PlaySettingsForm({
  settings,
  onChange,
  scoreNote,
  hideInject = false,
  variant = "documents",
}: {
  settings: PlaySettings;
  onChange: (next: PlaySettings) => void;
  scoreNote: string;
  hideInject?: boolean;
  variant?: "documents" | "classes";
}) {
  const nextId = nextArticleId(settings.docs.map((doc) => doc.id));
  const display = settings.display ?? CLASS_PLAY_DEFAULTS.display;

  function patch(partial: Partial<PlaySettings>) {
    onChange({ ...settings, ...partial });
  }

  function patchDoc(id: string, partial: Partial<DocSetup>) {
    onChange({
      ...settings,
      docs: settings.docs.map((doc) => (doc.id === id ? { ...doc, ...partial } : doc)),
    });
  }

  function chooseScore(scoreMode: ScoreMode) {
    onChange({ ...settings, scoreMode });
  }

  const classA = settings.docs.find((doc) => doc.id === "A") ?? CLASS_PLAY_DEFAULTS.docs[0];
  const classB = settings.docs.find((doc) => doc.id === "B") ?? CLASS_PLAY_DEFAULTS.docs[1];
  const sentences = settings.sentenceUnits === true;
  const unit = sentences ? "zdań" : "faktów";
  const aMark = sentences ? "AS" : "AF";
  const bMark = sentences ? "BS" : "BF";
  const xMark = sentences ? "XS" : "XF";
  const mix = settings.classMix ?? CLASS_PLAY_DEFAULTS.classMix;
  const swapPercent = Number.isFinite(settings.swapPercent) ? settings.swapPercent : CLASS_PLAY_DEFAULTS.swapPercent;
  const fromResearch = settings.researchIntra === true;
  const researchNear = Number.isFinite(settings.researchNear) ? settings.researchNear : CLASS_PLAY_DEFAULTS.researchNear;
  const researchFloor = Number.isFinite(settings.researchFloor) ? settings.researchFloor : CLASS_PLAY_DEFAULTS.researchFloor;
  const researchNearB = Number.isFinite(settings.researchNearB) ? settings.researchNearB : CLASS_PLAY_DEFAULTS.researchNearB;
  const researchFloorB = Number.isFinite(settings.researchFloorB) ? settings.researchFloorB : CLASS_PLAY_DEFAULTS.researchFloorB;
  const researchNearX = Number.isFinite(settings.researchNearX) ? settings.researchNearX : CLASS_PLAY_DEFAULTS.researchNearX;
  const researchFloorX = Number.isFinite(settings.researchFloorX) ? settings.researchFloorX : CLASS_PLAY_DEFAULTS.researchFloorX;
  const insideA = (distance: number) => intraClass(true, researchNear, researchFloor, settings.lambda, distance);
  const insideB = (distance: number) => intraClass(true, researchNearB, researchFloorB, settings.lambda, distance);
  const insideX = (distance: number) => Math.max(0, intraClass(true, researchNearX, researchFloorX, settings.lambda, distance));

  return (
    <>
      {variant === "classes" ? (
        <fieldset className="play-fieldset">
          <legend>{sentences ? "Klasy zdań" : "Klasy faktów"}</legend>
          <p>
            Klasa A jest pozytywna i ma zostać w artykule. Klasa B jest neutralna.
            Klasa −A (X) ma zniknąć z artykułu. Wewnątrz klasy {sentences ? "zdania" : "fakty"} −A są do siebie podobne, tak jak w A i w B.
            Podobieństwo od–do jest zakresem losowania. Sąsiedzi i dalej stoją obok i opisują kształt z badań.
            Ta sama jednostka ma 1. Zakres klasy −A (X) jest losowany dla par z klasą A i z klasą B i nie schodzi poniżej 0.
            Zakres klasy B jest losowany dla par z klasą A.
            {sentences ? " Każda jednostka jest jednym zdaniem." : ""}
          </p>
          <div className="play-docs-form">
            <div className="play-doc-row play-class-row">
              <strong>Klasa A</strong>
              <Field label={sentences ? "Liczba zdań" : "Liczba faktów"} min={1} value={classA.facts} onChange={(facts) => patchDoc("A", { facts })} />
              <Field label="Podobieństwo od" step={0.01} min={-1} max={1} value={classA.simFrom} onChange={(simFrom) => patchDoc("A", { simFrom })} />
              <Field label="Podobieństwo do" step={0.01} min={-1} max={1} value={classA.simTo} onChange={(simTo) => patchDoc("A", { simTo })} />
              <Field label="Sąsiedzi" step={0.01} min={-1} max={1} value={researchNear} onChange={(researchNear) => patch({ researchNear })} />
              <Field label="Dalej" step={0.01} min={-1} max={1} value={researchFloor} onChange={(researchFloor) => patch({ researchFloor })} />
            </div>
            <div className="play-doc-row play-class-row">
              <strong>Klasa B</strong>
              <Field label={sentences ? "Liczba zdań" : "Liczba faktów"} min={1} value={classB.facts} onChange={(facts) => patchDoc("B", { facts })} />
              <Field label="Podobieństwo od" step={0.01} min={-1} max={1} value={classB.simFrom} onChange={(simFrom) => patchDoc("B", { simFrom })} />
              <Field label="Podobieństwo do" step={0.01} min={-1} max={1} value={classB.simTo} onChange={(simTo) => patchDoc("B", { simTo })} />
              <Field label="Sąsiedzi" step={0.01} min={-1} max={1} value={researchNearB} onChange={(researchNearB) => patch({ researchNearB })} />
              <Field label="Dalej" step={0.01} min={-1} max={1} value={researchFloorB} onChange={(researchFloorB) => patch({ researchFloorB })} />
            </div>
            <div className="play-doc-row play-class-row">
              <strong>Klasa −A (X)</strong>
              <Field label={sentences ? "Liczba zdań" : "Liczba faktów"} min={1} value={settings.noiseFacts} onChange={(noiseFacts) => patch({ noiseFacts })} />
              <Field label="Podobieństwo od" step={0.01} min={0} max={1} value={settings.noiseFrom} onChange={(noiseFrom) => patch({ noiseFrom: Math.max(0, noiseFrom) })} />
              <Field label="Podobieństwo do" step={0.01} min={0} max={1} value={settings.noiseTo} onChange={(noiseTo) => patch({ noiseTo: Math.max(0, noiseTo) })} />
              <Field label="Sąsiedzi" step={0.01} min={0} max={1} value={researchNearX} onChange={(researchNearX) => patch({ researchNearX })} />
              <Field label="Dalej" step={0.01} min={0} max={1} value={researchFloorX} onChange={(researchFloorX) => patch({ researchFloorX })} />
            </div>
            <div className="play-fields">
              <Field label="Lambda λ" step={0.01} min={0} disabled={fromResearch} value={settings.lambda} onChange={(lambda) => patch({ lambda })} />
              <Checkbox
                checked={fromResearch}
                label="Wewnątrz klasy ze średniej z badań"
                onChange={() => patch({ researchIntra: !fromResearch })}
              />
            </div>
            <p>
              {fromResearch
                ? `Ta sama jednostka ma wagę 1. Sąsiedzi mają pole «sąsiedzi», a dalsze ${sentences ? "zdania" : "fakty"} pole «dalej». Między nimi waga spada tak, jak nadwyżka sąsiadów nad poziomem tematu w DiverseSumm, i od około 8. pozycji zostaje płaska. Klasy A, B i −A mają własne pola sąsiadów i dalej. Pary A z B losują się z zakresu od–do klasy B. Pary −A z A albo z B losują się z zakresu −A i zostają na 0 albo wyżej.`
                : `Każda para różnych ${sentences ? "zdań" : "faktów"} w klasie losuje wagę z podobieństwa od–do tej klasy. Wewnątrz −A losowanie idzie z zakresu klasy A, więc zostaje dodatnie. Pary −A z innymi klasami losują się z zakresu −A. Pola sąsiedzi i dalej czekają na kształt z badań.`}
            </p>
          </div>
          <RelationTable
            summary="Relacje wewnątrz klasy A"
            caption={fromResearch
              ? "Przekątna to 1. Sąsiedzi mają «sąsiedzi», a od około 8. pozycji waga zostaje na «dalej»."
              : "Przekątna to 1. Pozostałe pary losują się z podobieństwa od–do. Tabela pokazuje jedno takie losowanie."}
            corner="A \ A"
            rowPrefix={aMark}
            columnPrefix={aMark}
            rowCount={classA.facts}
            columnCount={classA.facts}
            valueAt={(row, column) => fromResearch
              ? insideA(Math.abs(row - column))
              : classBandPreview(classA.simFrom, classA.simTo, row, column)}
          />
          <RelationTable
            summary="Relacje wewnątrz klasy B"
            caption={fromResearch
              ? "Ten sam krótki spadek co w A, z pól sąsiedzi i dalej klasy B. Pary z klasą A losują się z zakresu od–do klasy B."
              : "Przekątna to 1. Pozostałe pary losują się z podobieństwa od–do klasy B. Tabela pokazuje jedno takie losowanie."}
            corner="B \ B"
            rowPrefix={bMark}
            columnPrefix={bMark}
            rowCount={classB.facts}
            columnCount={classB.facts}
            valueAt={(row, column) => fromResearch
              ? insideB(Math.abs(row - column))
              : classBandPreview(classB.simFrom, classB.simTo, row, column)}
          />
          <RelationTable
            summary="Relacje wewnątrz klasy −A (X)"
            caption={fromResearch
              ? "Ten sam krótki spadek co w A, z pól sąsiedzi i dalej klasy −A. Waga nie schodzi poniżej 0."
              : "Przekątna to 1. Pozostałe pary losują się z podobieństwa od–do klasy A. Tabela pokazuje jedno takie losowanie."}
            corner="−A \ −A"
            rowPrefix={xMark}
            columnPrefix={xMark}
            rowCount={settings.noiseFacts}
            columnCount={settings.noiseFacts}
            valueAt={(row, column) => fromResearch
              ? insideX(Math.abs(row - column))
              : classBandPreview(Math.max(0, classA.simFrom), Math.max(0, classA.simTo), row, column)}
          />
          <RelationTable
            summary="Relacje klasy A do −A (X)"
            caption={`Wiersz to ${sentences ? "zdanie" : "fakt"} A, kolumna to ${sentences ? "zdanie" : "fakt"} −A (X). Para losuje się z zakresu klasy −A i nie schodzi poniżej 0. Tabela pokazuje jedno takie losowanie.`}
            corner="A \ −A (X)"
            rowPrefix={aMark}
            columnPrefix={xMark}
            rowCount={classA.facts}
            columnCount={settings.noiseFacts}
            valueAt={(row, column) => classCrossPreview(settings.noiseFrom, settings.noiseTo, row, column)}
          />
        </fieldset>
      ) : null}
      {variant === "classes" ? (
        <fieldset className="play-fieldset">
          <legend>Zbiory do analizy</legend>
          <p>
            Najpierw wymieniamy wylosowaną część {unit} A z tyloma {unit} B.
            Te {sentences ? "zdania" : "fakty"} A stoją potem w zbiorze B, ale nie wchodzą w poniższe 100%.
            Sto procent liczymy wyłącznie z {unit} B, które zostały po zamianie:
            60% z reszty A, 20% z −A (X) i 20% własnych {unit} B.
            Wymienione {sentences ? "zdania" : "fakty"} A i tak idą dalej, do zdań i scalania.
          </p>
          <div className="play-mix">
            <div className="play-mix-row">
              <strong>Zamiana A ↔ B</strong>
              <Field
                label={sentences ? "% zdań A" : "% faktów A"}
                step={1}
                min={0}
                max={100}
                value={swapPercent}
                onChange={(next) => patch({ swapPercent: next })}
              />
              <span>{aMark}x ↔ {bMark}y. Tyle procent {unit} A zamieniamy z tyloma {unit} B.</span>
            </div>
            <div className="play-mix-row">
              <strong>B z reszty A</strong>
              <Field
                label="% pozostałych B"
                step={1}
                min={0}
                max={100}
                value={mix.a}
                onChange={(value) => patch({ classMix: balanceClassMix(mix, "a", value) })}
              />
              <span>Tyle procent {unit} B, które zostały, bierzemy z reszty A, z powtórzeniami.</span>
            </div>
            <div className="play-mix-row">
              <strong>B z −A (X)</strong>
              <Field
                label="% pozostałych B"
                step={1}
                min={0}
                max={100}
                value={mix.negA}
                onChange={(value) => patch({ classMix: balanceClassMix(mix, "negA", value) })}
              />
              <span>Tyle procent pozostałych {unit} B bierzemy z klasy −A (X).</span>
            </div>
            <div className="play-mix-row">
              <strong>B z B</strong>
              <Field
                label="% pozostałych B"
                step={1}
                min={0}
                max={100}
                value={mix.b}
                onChange={(value) => patch({ classMix: balanceClassMix(mix, "b", value) })}
              />
              <span>Tyle procent zostaje własnymi {unit} B.</span>
            </div>
          </div>
          <p>
            Pozostałe {unit} B: {mix.a}% + {mix.negA}% + {mix.b}% = {mix.a + mix.negA + mix.b}%. {sentences ? "Zdania" : "Fakty"} A z zamiany dochodzą obok tego rachunku.
          </p>
        </fieldset>
      ) : null}
      {variant === "documents" ? (
      <fieldset className="play-fieldset">
        <legend>Dokumenty</legend>
        <p>A - źródło · B, C… - pozostałe artykuły · X - szum.</p>
        <div className="play-docs-form">
          {settings.docs.map((doc) => (
            <div className={hideInject ? "play-doc-row play-doc-compact" : "play-doc-row"} key={doc.id}>
              <strong>{articleTitle(doc.id)}</strong>
              <Field label="Liczba faktów" min={1} value={doc.facts} onChange={(facts) => patchDoc(doc.id, { facts })} />
              <Field label="Podobieństwo od" step={0.01} min={-1} max={1} value={doc.simFrom} onChange={(simFrom) => patchDoc(doc.id, { simFrom })} />
              <Field label="Podobieństwo do" step={0.01} min={-1} max={1} value={doc.simTo} onChange={(simTo) => patchDoc(doc.id, { simTo })} />
              {hideInject ? null : (
                <Field
                  label="P wstrzyknięcia"
                  step={0.01}
                  min={0}
                  max={1}
                  value={doc.inject}
                  onChange={(inject) => patchDoc(doc.id, { inject })}
                />
              )}
              {doc.id === "A" || doc.id === "B" ? <span /> : (
                <Button onClick={() => patch({ docs: settings.docs.filter((item) => item.id !== doc.id) })}>Usuń</Button>
              )}
            </div>
          ))}
          <div className={hideInject ? "play-doc-row play-doc-compact" : "play-doc-row"}>
            <strong>X (szum)</strong>
            <Field label="Liczba faktów" min={1} value={settings.noiseFacts} onChange={(noiseFacts) => patch({ noiseFacts })} />
            <Field label="Podobieństwo od" step={0.01} min={-1} max={1} value={settings.noiseFrom} onChange={(noiseFrom) => patch({ noiseFrom })} />
            <Field label="Podobieństwo do" step={0.01} min={-1} max={1} value={settings.noiseTo} onChange={(noiseTo) => patch({ noiseTo })} />
            {hideInject ? null : (
              <Field label="P wstrzyknięcia" step={0.01} min={0} max={1} value={settings.noiseInject} onChange={(noiseInject) => patch({ noiseInject })} />
            )}
          </div>
          <div className="play-actions">
            <Button
              disabled={nextId === null}
              onClick={() => {
                if (!nextId) return;
                patch({ docs: [...settings.docs, { id: nextId, facts: 20, simFrom: 1, simTo: 0, inject: 0 }] });
              }}
            >
              + Dodaj artykuł
            </Button>
          </div>
        </div>
      </fieldset>
      ) : null}
      <fieldset className="play-fieldset">
        <legend>{sentences ? "Zdania" : "Okna i zdania"}</legend>
        <p>
          {sentences
            ? "Każde zdanie klasy jest jedną jednostką. Nie ma okna i nie ma kilku faktów w jednym zdaniu."
            : "Jedno zdanie na okno. Przesunięcie 1 daje okna 0–9, 1–10, 2–11. Losowo każde zdanie dostaje inną liczbę faktów, od 1 do n."}
        </p>
        {sentences ? null : (
        <div className="play-fields">
          <Field label="Wielkość okna" min={3} value={settings.window} onChange={(window) => patch({ window: Math.max(3, window) })} />
          <Field
            label="Przesunięcie"
            min={1}
            value={Number.isFinite(settings.windowStep) ? settings.windowStep : 1}
            onChange={(windowStep) => patch({ windowStep: Math.max(1, windowStep) })}
          />
          <Field
            label="n, maksimum faktów"
            min={1}
            value={settings.factsPerSentence}
            onChange={(factsPerSentence) => patch({ factsPerSentence: Math.max(1, factsPerSentence) })}
          />
          <Checkbox checked={settings.randomN} label="Losowo od 1 do n" onChange={() => patch({ randomN: !settings.randomN })} />
          <Checkbox
            checked={settings.repeatFacts === true}
            label="Z powtórzeniami"
            onChange={() => patch({ repeatFacts: settings.repeatFacts !== true })}
          />
        </div>
        )}
      </fieldset>
      <fieldset className="play-fieldset">
        <legend>Zakresy decyzji</legend>
        <p>Przy wspólnej granicy lub nakładaniu zakresów pierwszeństwo ma D - F - A - R. Wynik poza zakresami to R.</p>
        <div className="play-ranges">
          {DECISION_RANGES.map((range) => (
            <div className="play-range" key={range.label}>
              <span>{range.label}</span>
              <Field
                label="od"
                step={0.01}
                min={-1}
                max={1}
                value={settings[range.from] as number}
                onChange={(value) => patch({ [range.from]: value })}
              />
              <Field
                label="do"
                step={0.01}
                min={-1}
                max={1}
                value={settings[range.to] as number}
                onChange={(value) => patch({ [range.to]: value })}
              />
            </div>
          ))}
        </div>
      </fieldset>
      <fieldset className="play-fieldset">
        <legend>Podobieństwo zdań</legend>
        <p>{scoreNote}</p>
        <div className="play-actions" role="group" aria-label="Sposób łączenia podobieństw">
          {SCORE_MODES.map((mode) => (
            <Button
              key={mode.id}
              active={settings.scoreMode === mode.id}
              aria-pressed={settings.scoreMode === mode.id}
              onClick={() => chooseScore(mode.id)}
            >
              {mode.label}
            </Button>
          ))}
        </div>
        <p>{sentences
          ? "Zdanie ma jedną jednostkę, więc wszystkie pary, best-match i skojarzenie dają tę samą wagę."
          : SCORE_MODES.find((mode) => mode.id === settings.scoreMode)?.lead}</p>
      </fieldset>
      {variant === "classes" ? (
        <fieldset className="play-fieldset">
          <legend>Wyświetlaj</legend>
          <p>Liczby liczone są po scalaniu, na dole strony.</p>
          <div className="play-fields">
            <Checkbox
              checked={display.aCoverage}
              label="Pokrycie zdań klasy A"
              onChange={() => patch({ display: { ...display, aCoverage: !display.aCoverage } })}
            />
            <Checkbox
              checked={display.bEntered}
              label="Ile B weszło"
              onChange={() => patch({ display: { ...display, bEntered: !display.bEntered } })}
            />
            <Checkbox
              checked={display.negA}
              label="Czy weszło −A (X)"
              onChange={() => patch({ display: { ...display, negA: !display.negA } })}
            />
            <Checkbox
              checked={display.purity}
              label="Udział klasy A w dokumencie"
              onChange={() => patch({ display: { ...display, purity: !display.purity } })}
            />
          </div>
        </fieldset>
      ) : null}
    </>
  );
}
