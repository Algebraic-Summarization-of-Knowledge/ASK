"""Sentence cosine similarity versus distance in the supplied AP PDFs.

Run from the repository root:
    python backend/sentence_distance.py
    python backend/sentence_distance.py --pdf <original Louvre PDF>
    python backend/sentence_distance.py --study astronauts --pdf <original NASA PDF>

The saved article is the reproducible input; the PDF is needed only to extract it again.
"""
import argparse
import hashlib
import importlib.metadata
import json
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from context_windows import ABBREV, DOT, INITIAL

ROOT = Path(__file__).resolve().parents[1]
ARTICLE = ROOT / "research" / "sentence_distance" / "louvre_article.json"
OUTPUT = ROOT / "frontend" / "src" / "researchData" / "louvreDistance.json"
FIGURE = OUTPUT.with_suffix(".svg")
PERMUTATION_FIGURE = OUTPUT.with_name("louvrePermutation.svg")
PERMUTATIONS = 1000
PERMUTATION_SEED = 20261217
MODEL = "sentence-transformers/all-MiniLM-L6-v2"
URL = "https://apnews.com/article/louvre-museum-heist-paris-france-jewelry-investigation-49908bce644d7a7dfd9487e54f6b0150"


def extract_article(pdf: Path) -> dict:
    from pypdf import PdfReader

    pages = [unicodedata.normalize("NFKC", page.extract_text() or "") for page in PdfReader(pdf).pages]
    if len(pages) != 3 or "WORLD NEWS" not in pages[0] or "____" not in pages[2]:
        raise ValueError("Nie rozpoznano układu przesłanego, trzystronicowego PDF-u AP.")
    pages[0] = pages[0].split("WORLD NEWS", 1)[0]
    pages[2] = pages[2].split("____", 1)[0]
    excluded = {
        "What investigators want to know", "How France handles arrests",
        "Inside the investigation", "What happens next?", "But here’s what we know so far about the case:",
        "But here's what we know so far about the case:",
    }
    lines = []
    for page in pages:
        for line in page.splitlines():
            line = line.strip()
            if not line or line in excluded or line.startswith("https://apnews.com/"):
                continue
            if re.match(r"^\d{2}\.\d{2}\.\d{4},", line):
                continue
            lines.append(line)
    # Preserve real hyphens split by PDF line wrapping, e.g. "plot-\nlike".
    text = re.sub(r"-\s*\n\s*", "-", "\n".join(lines))
    text = re.sub(r"\s+", " ", text).strip()
    if "PARIS (AP)" not in text[:30] or len(text) < 4000:
        raise ValueError("Nie udało się wydzielić kompletnego tekstu artykułu.")
    return {
        "title": "What to know about the Louvre heist investigation",
        "publisher": "Associated Press", "authors": ["Nicolas Vaux-Montagny", "Sam Metz"],
        "updated": "2025-10-30", "url": URL, "pdfFile": pdf.name,
        "pdfSha256": hashlib.sha256(pdf.read_bytes()).hexdigest(),
        "cleaning": "Usunięto metadane strony, podpis wideo, nagłówki sekcji, zdanie wprowadzające listę, stopki, notę redakcyjną i biografię autora. Zachowano tekst główny i cytaty. Znormalizowano ligatury PDF (NFKC) i łamanie wierszy.",
        "text": text,
    }


def extract_astronauts_article(pdf: Path) -> dict:
    """Clean the specific five-page AP PDF, retaining intro and interview content."""
    from pypdf import PdfReader

    pages = [unicodedata.normalize("NFKC", page.extract_text() or "") for page in PdfReader(pdf).pages]
    if len(pages) != 5 or "NASA astronauts Butch Wilmore" not in pages[0] or "Marcia Dunn, AP reporter:" not in pages[1]:
        raise ValueError("Nie rozpoznano pięciostronicowego PDF-u AP o astronautach.")
    # Explicit content boundaries exclude repeated footers, photo captions and credits.
    blocks = [
        pages[0].split("On this episode", 1)[0],
        pages[1].split("___", 1)[1].split("NASA astronauts Butch Wilmore and Suni Williams are greeted", 1)[0],
        pages[2].split("NASA’s SpaceX Crew-9 members pose", 1)[0],
        pages[3].split("PANJWANI: Launch audio courtesy", 1)[0],
    ]
    for block, marker in zip(blocks[1:], ["Marcia Dunn, AP reporter:", "There are only three ways", "Butch in particular"]):
        if marker not in block:
            raise ValueError("Zmienił się układ PDF-u; sprawdź granice ekstrakcji.")
    text = " ".join(blocks)
    text = re.sub(r"(?:Marcia Dunn, AP reporter|Haya Panjwani, AP correspondent|PANJWANI|DUNN):\s*", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) < 7000 or "License this photo" in text or "apnews.com/article/" in text:
        raise ValueError("Nie udało się oczyścić całego tekstu rozmowy.")
    return {
        "title": "Behind the story of the return of stuck NASA astronauts Butch Wilmore and Suni Williams",
        "publisher": "Associated Press", "authors": ["Haya Panjwani"], "updated": "2025-03-18",
        "url": "https://apnews.com/article/stuck-astronauts-space-spacex-williams-wilmore-23138bc21431771e91418d5cab40bbf4",
        "pdfFile": pdf.name, "pdfSha256": hashlib.sha256(pdf.read_bytes()).hexdigest(),
        "cleaning": "Zachowano dwa akapity wstępu i transkrypcję rozmowy. Usunięto etykiety mówców, zapowiedź audio ze strony tytułowej i zakończenie audycji, podpisy zdjęć, metadane, stopki i biografię autorki. Znormalizowano ligatury PDF (NFKC) i białe znaki. Pozostawiono krótkie wypowiedzi i pytania; to transkrypcja rozmowy, a nie zwykły tekst prasowy.",
        "text": text,
    }


def article_sentences(text: str) -> list[str]:
    """Existing abbreviation protection, with closing quotes kept in their sentence."""
    text = re.sub(r"\s+", " ", text).strip()
    protected = ABBREV.sub(lambda m: m.group(0)[:-1] + DOT, text)
    protected = INITIAL.sub(lambda m: m.group(0)[:-1] + DOT, protected)
    sentences = []
    start = 0
    for match in re.finditer(r'''[.!?]["'”’]*(?:\s+|$)''', protected):
        part = protected[start:match.end()].strip().replace(DOT, ".")
        if part:
            sentences.append(part)
        start = match.end()
    tail = protected[start:].strip().replace(DOT, ".")
    if tail:
        sentences.append(tail)
    return sentences


def permutation_control(matrix: np.ndarray, runs: int = PERMUTATIONS, seed: int = PERMUTATION_SEED) -> dict:
    """One-sided order-randomization control conditional on the fixed cosine matrix."""
    matrix = np.asarray(matrix, dtype=np.float64)
    if matrix.ndim != 2 or matrix.shape[0] != matrix.shape[1] or len(matrix) < 2:
        raise ValueError("Macierz musi być kwadratowa i zawierać przynajmniej dwa zdania.")
    if not np.all(np.isfinite(matrix)) or not np.allclose(matrix, matrix.T):
        raise ValueError("Macierz cosinusów musi być skończona i symetryczna.")
    if runs < 1:
        raise ValueError("Liczba tasowań musi być dodatnia.")
    observed = float(np.mean(np.diag(matrix, k=1)))
    rng = np.random.default_rng(seed)
    means = []
    for _ in range(runs):
        order = rng.permutation(len(matrix))
        means.append(float(np.mean(matrix[order[:-1], order[1:]])))
    # Treat roundoff-level differences as ties, which belong in the upper tail.
    exceedances = sum(value >= observed - 1e-12 for value in means)
    expected = float(np.mean(matrix[np.triu_indices(len(matrix), k=1)]))
    return {
        "runs": runs, "seed": seed, "rng": "numpy.default_rng/PCG64", "alternative": "greater",
        "statistic": "Mean cosine of consecutive sentences in a linear order (no wraparound).",
        "observed": observed, "means": means, "randomMean": float(np.mean(means)),
        "randomStd": float(np.std(means)), "q025": float(np.quantile(means, .025)),
        "q975": float(np.quantile(means, .975)), "expectedRandomMean": expected,
        "differenceFromExpected": observed - expected, "exceedances": exceedances,
        "pMonteCarlo": (exceedances + 1) / (runs + 1), "tieTolerance": 1e-12,
    }


def matrix_from_report(report: dict) -> np.ndarray:
    n = report["sentenceCount"]
    matrix = np.eye(n, dtype=np.float64)
    if len(report["pairs"]) != n * (n - 1) // 2:
        raise ValueError("Zapis nie zawiera wszystkich par zdań.")
    seen = set()
    for pair in report["pairs"]:
        i, j = pair["i"], pair["j"]
        if not 0 <= i < j < n or (i, j) in seen:
            raise ValueError("Niepoprawne lub powtórzone indeksy par.")
        seen.add((i, j))
        matrix[i, j] = matrix[j, i] = pair["similarity"]
    return matrix


def summarize(vectors: np.ndarray) -> dict:
    vectors = np.asarray(vectors, dtype=np.float64)
    if vectors.ndim != 2 or vectors.shape[0] < 2 or vectors.shape[1] < 1:
        raise ValueError("Potrzeba co najmniej dwóch niepustych wektorów zdań.")
    norms = np.linalg.norm(vectors, axis=1)
    if not np.all(np.isfinite(vectors)) or np.any(norms == 0):
        raise ValueError("Embeddingi muszą być skończone i niezerowe.")
    unit = vectors / norms[:, None]
    matrix = np.clip(unit @ unit.T, -1, 1)
    n = len(unit)
    pairs = [{"i": i, "j": j, "distance": j - i, "similarity": float(matrix[i, j])}
             for i in range(n) for j in range(i + 1, n)]
    distances = []
    for distance in range(1, n):
        values = np.diag(matrix, k=distance)
        distances.append({
            "distance": distance, "count": len(values), "mean": float(np.mean(values)),
            "median": float(np.median(values)), "std": float(np.std(values)),
            "q25": float(np.quantile(values, .25)), "q75": float(np.quantile(values, .75)),
            "min": float(np.min(values)), "max": float(np.max(values)),
        })
    far_distance = (n + 1) // 2
    return {
        "sentenceCount": n, "pairCount": len(pairs), "distances": distances, "pairs": pairs,
        "overallMean": float(np.mean([p["similarity"] for p in pairs])),
        "adjacentMean": distances[0]["mean"],
        "farDistance": far_distance,
        "farMean": float(np.mean([p["similarity"] for p in pairs if p["distance"] >= far_distance])),
        "spread": "Pasmo i kwartyle opisują rozrzut par, nie przedział ufności. Odchylenie standardowe liczone z ddof=0.",
    }


def save_figure(report: dict, path: Path) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    rows = report["distances"]
    x = [r["distance"] for r in rows]
    fig, (ax, counts) = plt.subplots(2, 1, figsize=(10, 5.4), sharex=True,
                                    gridspec_kw={"height_ratios": [4, 1]}, layout="constrained")
    ax.fill_between(x, [r["q25"] for r in rows], [r["q75"] for r in rows],
                    color="#dbe5ef", label="25.-75. percentyl par")
    ax.plot(x, [r["mean"] for r in rows], color="#254b70", marker=".", label="Średnia")
    ax.set(ylabel="Podobieństwo cosinusowe", ylim=(-1, 1),
           title=report.get("distanceTitle", "Podobieństwo a odległość zdań w artykule AP o kradzieży w Luwrze"))
    ax.axhline(0, color="#aaa", lw=.7)
    ax.grid(axis="y", alpha=.2)
    ax.legend(loc="lower left", frameon=False)
    counts.bar(x, [r["count"] for r in rows], color="#8798a8", width=.8)
    counts.set(xlabel="Odległość w zdaniach (1 = bezpośredni sąsiedzi)", ylabel="Pary", xlim=(.5, len(rows) + .5))
    fig.savefig(path, format="svg", metadata={"Description": "Embeddingi samych zdań MiniLM; każda para i<j raz; pasmo to rozrzut, nie niepewność średniej."})
    plt.close(fig)


def save_permutation_figure(report: dict, path: Path) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    result = report["permutation"]
    fig, ax = plt.subplots(figsize=(10, 4.5), layout="constrained")
    ax.hist(result["means"], bins=30, color="#b9cada", edgecolor="white", label="Losowa kolejność zdań")
    ax.axvline(result["observed"], color="#a4382b", linewidth=2,
               label=f'Oryginalna kolejność: {result["observed"]:.3f}')
    ax.axvline(result["expectedRandomMean"], color="#254b70", linestyle="--",
               label=f'Oczekiwana średnia losowa: {result["expectedRandomMean"]:.3f}')
    ax.set(xlabel=report.get("permutationXLabel", "Średnie podobieństwo sąsiadów po tasowaniu"), ylabel="Liczba tasowań",
           title=report.get("permutationTitle", f'Kontrola kolejności: {result["runs"]} tasowań tych samych zdań'))
    ax.legend(frameon=False, loc="upper right")
    ax.grid(axis="y", alpha=.2)
    fig.savefig(path, format="svg", metadata={"Description": "Kontrola permutacyjna kolejności zdań jednego artykułu. Histogram statystyk, bez ponownego liczenia embeddingów."})
    plt.close(fig)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--study", choices=["louvre", "astronauts"], default="louvre", help="Zapisany artykuł PDF do analizy")
    parser.add_argument("--pdf", type=Path, help="Oryginalny PDF AP do ponownego wydzielenia artykułu")
    parser.add_argument("--reuse-scores", action="store_true", help="Użyj zapisanych cosinusów bez ponownego liczenia embeddingów")
    parser.add_argument("--permutations", type=int, default=PERMUTATIONS)
    parser.add_argument("--seed", type=int, default=PERMUTATION_SEED)
    args = parser.parse_args()
    if args.permutations < 1 or args.seed < 0:
        parser.error("Liczba tasowań musi być dodatnia, a ziarno nieujemne.")
    article_path = ARTICLE if args.study == "louvre" else ARTICLE.with_name("astronauts_article.json")
    output_path = OUTPUT if args.study == "louvre" else OUTPUT.with_name("astronautsDistance.json")
    figure_path = output_path.with_suffix(".svg")
    permutation_path = PERMUTATION_FIGURE if args.study == "louvre" else OUTPUT.with_name("astronautsPermutation.svg")
    if args.pdf:
        extractor = extract_article if args.study == "louvre" else extract_astronauts_article
        article = extractor(args.pdf)
        article_path.parent.mkdir(parents=True, exist_ok=True)
        article_path.write_text(json.dumps(article, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    article = json.loads(article_path.read_text(encoding="utf-8"))
    sentences = article_sentences(article["text"])
    if args.reuse_scores:
        report = json.loads(output_path.read_text(encoding="utf-8"))
        digest = hashlib.sha256(article["text"].encode()).hexdigest()
        if report["inputSha256"] != digest or report["sentences"] != sentences:
            raise ValueError("Tekst lub segmentacja zmieniły się; trzeba ponownie policzyć embeddingi.")
        report["permutation"] = permutation_control(matrix_from_report(report), args.permutations, args.seed)
        report["permutationComputedUtc"] = datetime.now(timezone.utc).isoformat()
        report["schemaVersion"] = 2
        output_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        save_permutation_figure(report, permutation_path)
        print(json.dumps({key: value for key, value in report["permutation"].items() if key != "means"}))
        return
    from embeddings import _get_model, embed_texts
    from huggingface_hub import try_to_load_from_cache
    config = try_to_load_from_cache(MODEL, "config.json")
    revision = Path(config).parent.name if isinstance(config, str) else None
    model = _get_model()
    vectors = embed_texts(sentences)
    lengths = [len(model.tokenizer.encode(sentence, add_special_tokens=True)) for sentence in sentences]
    report = summarize(vectors)
    report.update({
        "schemaVersion": 2, "article": article, "sentences": sentences, "model": MODEL,
        "modelRevision": getattr(model._first_module().auto_model.config, "_commit_hash", None) or revision,
        "generatedUtc": datetime.now(timezone.utc).isoformat(),
        "inputSha256": hashlib.sha256(article["text"].encode()).hexdigest(),
        "context": False, "maxSequenceLength": model.max_seq_length,
        "truncatedSentenceCount": sum(length > model.max_seq_length for length in lengths),
        "tokenCounts": lengths,
        "versions": {name: importlib.metadata.version(name) for name in ["numpy", "sentence-transformers", "torch", "transformers"]},
    })
    report["distanceTitle"] = "Podobieństwo a odległość zdań: powrót astronautów NASA" if args.study == "astronauts" else "Podobieństwo a odległość zdań w artykule AP o kradzieży w Luwrze"
    report["permutation"] = permutation_control(matrix_from_report(report), args.permutations, args.seed)
    report["permutationComputedUtc"] = datetime.now(timezone.utc).isoformat()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    save_figure(report, figure_path)
    save_permutation_figure(report, permutation_path)
    print(json.dumps({key: report[key] for key in ["sentenceCount", "pairCount", "adjacentMean", "farMean", "truncatedSentenceCount"]}))


if __name__ == "__main__":
    main()
