import { useLayoutEffect, useRef, useState, type ComponentType } from "react";
import ContextWeight from "./ContextWeight";
import SentenceDistanceResearch from "./SentenceDistanceResearch";
import ModelComparisonResearch from "./ModelComparisonResearch";
import PlaygroundPdfResearch from "./PlaygroundPdfResearch";
import PlaygroundClassResearch from "./PlaygroundClassResearch";
import PlaygroundCompareResearch from "./PlaygroundCompareResearch";

// Add each study here with its own report component.
const studies: {
  id: string;
  title: string;
  description: string;
  Report: ComponentType;
}[] = [
  {
    id: "sentence-distance",
    title: "Podobieństwo a odległość zdań",
    description: "Rozkład podobieństw par zdań, zależność od odległości i różnice między artykułami DiverseSumm.",
    Report: SentenceDistanceResearch,
  },
  {
    id: "model-comparison",
    title: "Porównanie modeli i analiza błędów",
    description:
      "Porównanie klasyfikacji par zdań z artykułów: wyniki benchmarku, przykłady pomyłek i wnioski z eksperymentu.",
    Report: ModelComparisonResearch,
  },
  {
    id: "context-weight",
    title: "Ustalenie progu okien kontekstowych",
    description: "Wagi previous, lead i next oraz próg Youdena z sześciu badań.",
    Report: ContextWeight,
  },
  {
    id: "playground-pdf",
    title: "Playground na PDF-ach DiverseSumm",
    description: "Pełne przebiegi playgroundu na 50 tematach: progi, decyzje scalania i to, co zostaje w złożonym tekście.",
    Report: PlaygroundPdfResearch,
  },
  {
    id: "playground-classes",
    title: "Playground klas na PDF-ach",
    description: "Cztery przebiegi po 100 dokumentów: losowanie, pas sąsiedztwa, progi i porównanie z DiverseSumm.",
    Report: PlaygroundClassResearch,
  },
  {
    id: "playground-compare",
    title: "Porównanie faktów, zdań i DiverseSumm",
    description: "Progi klas na trzech playgroundach: pokrycie zdań klasy A, klasa B, klasa −A i udział A.",
    Report: PlaygroundCompareResearch,
  },
];

export default function Research() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = studies.find(study => study.id === selectedId);
  const panelRef = useRef<HTMLElement>(null);
  const lastOpenedId = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (!lastOpenedId.current) return;
    if (selectedId) {
      panelRef.current?.querySelector<HTMLElement>("h2")?.focus();
    } else {
      panelRef.current?.querySelector<HTMLButtonElement>(
        `[data-study-id="${lastOpenedId.current}"]`,
      )?.focus();
    }
  }, [selectedId]);

  return (
    <section className="panel wide research" aria-labelledby="research-title" ref={panelRef}>
      {selected ? (
        <>
          <nav className="research-navigation" aria-label="Nawigacja badań">
            <button className="btn" onClick={() => setSelectedId(null)}>
              ← Wszystkie badania
            </button>
          </nav>
          <selected.Report />
        </>
      ) : (
        <>
          <header className="research-intro">
            <p className="research-eyebrow" id="research-title">ASK / badania</p>
          </header>
          <ul className="research-catalog" aria-label="Dostępne badania">
            {studies.map(study => (
              <li key={study.id}>
                <button
                  className="research-study"
                  data-study-id={study.id}
                  aria-label={`Otwórz badanie: ${study.title}`}
                  onClick={() => {
                    lastOpenedId.current = study.id;
                    setSelectedId(study.id);
                  }}
                >
                  <span className="research-study-copy">
                    <strong>{study.title}</strong>
                    <span>{study.description}</span>
                  </span>
                  <span className="research-study-arrow" aria-hidden="true">→</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
