import Button from "./components/Button";
import Checkbox from "./components/Checkbox";
import {
  SCORE_MODES,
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
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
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

export default function PlaySettingsForm({
  settings,
  onChange,
  scoreNote,
  hideInject = false,
}: {
  settings: PlaySettings;
  onChange: (next: PlaySettings) => void;
  scoreNote: string;
  hideInject?: boolean;
}) {
  const nextId = nextArticleId(settings.docs.map((doc) => doc.id));
  const nMax = Math.max(2, settings.window - 1);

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

  return (
    <>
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
      <fieldset className="play-fieldset">
        <legend>Okna i zdania</legend>
        <p>Jedno zdanie na okno. Okna przesuwają się o jeden fakt i nie przekraczają granic artykułu.</p>
        <div className="play-fields">
          <Field label="Wielkość okna" min={3} value={settings.window} onChange={(window) => patch({ window: Math.max(3, window) })} />
          <Checkbox checked={settings.randomN} label="n faktów losowo" onChange={() => patch({ randomN: !settings.randomN })} />
          {settings.randomN ? null : (
            <Field
              label="n faktów na zdanie"
              min={2}
              max={nMax}
              value={settings.factsPerSentence}
              onChange={(factsPerSentence) => patch({ factsPerSentence })}
            />
          )}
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
        <p>{SCORE_MODES.find((mode) => mode.id === settings.scoreMode)?.lead}</p>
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
    </>
  );
}
