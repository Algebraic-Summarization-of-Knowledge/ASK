"""Liczy wagi okna na całym korpusie DiverseSumm i trzyma embeddingi w data/weights/."""

import json
from pathlib import Path

import numpy as np

from context_windows import make_context_windows, sentences_from_json
from embeddings import embed_texts
from weights.sweep import optimize

CACHE = Path(__file__).resolve().parents[2] / "data" / "weights"
RESULT = CACHE / "result.json"


def _embed(windows: list[dict]) -> dict[str, np.ndarray]:
    texts: list[str] = []
    ids: dict[str, int] = {}

    def number(text: str | None) -> int:
        if text is None:
            return -1
        if text not in ids:
            ids[text] = len(texts)
            texts.append(text)
        return ids[text]

    columns = {"lead": [], "prev": [], "next": []}
    for window in windows:
        columns["lead"].append(number(window["leading"]))
        columns["prev"].append(number(window["previous"]))
        columns["next"].append(number(window["next"]))

    vectors = embed_texts(texts)

    def take(indexes: list[int]) -> np.ndarray:
        rows = np.zeros((len(indexes), vectors.shape[1]), dtype=np.float32)
        for row, index in enumerate(indexes):
            if index >= 0:
                rows[row] = vectors[index]
        return rows

    return {name: take(indexes) for name, indexes in columns.items()}


def _article(path: Path) -> dict[str, np.ndarray]:
    cache = CACHE / path.parent.name / f"{path.stem}.npz"
    if cache.exists() and cache.stat().st_mtime >= path.stat().st_mtime:
        with np.load(cache) as saved:
            return {name: saved[name] for name in ("lead", "prev", "next")}

    windows = make_context_windows(sentences_from_json(path))
    empty = {name: np.zeros((0, 384), np.float32) for name in ("lead", "prev", "next")}
    embedded = _embed(windows) if windows else empty
    cache.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(cache, **embedded)
    return embedded


def _cosines(query: dict, candidate: dict) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Kosinusy okien query wobec okien candidate. Brak sąsiada to wektor zerowy, kosinus 0."""
    return (
        query["prev"] @ candidate["prev"].T,
        query["lead"] @ candidate["lead"].T,
        query["next"] @ candidate["next"].T,
    )


def _topic_pairs(articles: list[dict]) -> list[tuple[np.ndarray, np.ndarray, np.ndarray]]:
    pairs = []
    for index, query in enumerate(articles):
        if query["lead"].shape[0] == 0:
            continue
        for other_index, candidate in enumerate(articles):
            if index == other_index or candidate["lead"].shape[0] == 0:
                continue
            pairs.append(_cosines(query, candidate))
    return pairs


def analyze_corpus(corpus: Path) -> dict:
    folders = sorted(path for path in corpus.iterdir() if path.is_dir())
    if not folders:
        raise ValueError("Brak zbioru DiverseSumm.")

    topics = []
    for done, folder in enumerate(folders, start=1):
        paths = sorted(folder.glob("article_*.json"))
        topics.append([_article(path) for path in paths])
        print(f"wagi: {done}/{len(folders)} {folder.name}", flush=True)

    same_topic = [pair for articles in topics for pair in _topic_pairs(articles)]
    other_topic = []
    for index, articles in enumerate(topics):
        query = next((article for article in articles if article["lead"].shape[0]), None)
        other_articles = topics[(index + 1) % len(topics)]
        candidate = next((article for article in other_articles if article["lead"].shape[0]), None)
        if query is not None and candidate is not None:
            other_topic.append(_cosines(query, candidate))

    result = optimize(same_topic, other_topic)
    result["topics"] = len(folders)
    RESULT.parent.mkdir(parents=True, exist_ok=True)
    RESULT.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    return result


if __name__ == "__main__":
    found = analyze_corpus(Path(__file__).resolve().parents[2] / "corpus")
    corner = found["corner"]
    fit = found["fit"]
    print(
        f"róg prev {corner['prev']:.3f} lead {corner['lead']:.3f} next {corner['next']:.3f} "
        f"strata {corner['loss']:.4f} theta {corner['theta']:.2f}"
    )
    held = found["regularized"]
    print(
        f"spójne prev {fit['prev']:.3f} lead {fit['lead']:.3f} next {fit['next']:.3f} "
        f"strata {fit['loss']:.4f} theta {fit['theta']:.2f}"
    )
    print(
        f"entropia λ {found['lam']} prev {held['prev']:.3f} lead {held['lead']:.3f} next {held['next']:.3f} "
        f"razem {held['loss']:.4f} theta {held['theta']:.2f} "
        f"TPR {held['tpr']:.3f} FPR {held['fpr']:.3f} H1 {held['h1']} H2 {held['h2']}"
    )
    fitted = found["regression"]
    print(
        f"regresja prev {fitted['prev']:.3f} lead {fitted['lead']:.3f} next {fitted['next']:.3f} "
        f"R2 {fitted['r2']:.4f} b0 {fitted['intercept']:.4f} "
        f"theta {fitted['theta']:.2f} TPR {fitted['tpr']:.3f} FPR {fitted['fpr']:.3f} "
        f"H1 {fitted['h1']} H2 {fitted['h2']}"
    )
    for row in fitted["channels"]:
        print(
            f"  {row['name']}  β {row['beta']:.4f}  spadek {row['drop']:.4f}  "
            f"partial {row['partial']:.4f}  shapley {row['shapley']:.4f}  w {row['weight']:.3f}"
        )
    binned = found["binned"]
    print(
        f"przedziały prev {binned['prev']:.3f} lead {binned['lead']:.3f} next {binned['next']:.3f} "
        f"theta {binned['theta']:.2f} TPR {binned['tpr']:.3f} FPR {binned['fpr']:.3f} "
        f"H1 {binned['h1']} H2 {binned['h2']}"
    )
    for row in binned["channels"]:
        conditional = "—" if row["conditional"] is None else f"{row['conditional']:.4f}"
        print(f"  {row['name']}  I {row['marginal']:.4f}  I|lead {conditional}  w {row['weight']:.3f}")
    gained = found["signal"]
    print(
        f"CMI prev {gained['prev']:.3f} lead {gained['lead']:.3f} next {gained['next']:.3f} "
        f"theta {gained['theta']:.2f} TPR {gained['tpr']:.3f} FPR {gained['fpr']:.3f} "
        f"k {gained['neighbors']} próba {gained['sample']} "
        f"pary {gained['pairs_intra']}/{gained['pairs_inter']}"
    )
    for row in gained["channels"]:
        conditional = "—" if row["conditional"] is None else f"{row['conditional']:.4f}"
        both = "—" if row["both"] is None else f"{row['both']:.4f}"
        print(
            f"  {row['name']}  I {row['marginal']:.4f}  I|lead {conditional}  "
            f"I|oba {both}  przyrost {row['gain']:.4f}  w {row['weight']:.3f}"
        )
    for row in found["trace"]:
        print(
            f"  λ {row['lam']}  {row['prev']:.3f} {row['lead']:.3f} {row['next']:.3f}  "
            f"kontrast {row['contrast']:.4f} razem {row['total']:.4f}"
        )
