"""Fixed cohort of similarly long DiverseSumm articles, using existing scores.

Run: python backend/sentence_distance_cohort.py --min-sentences 40 --max-sentences 60
"""
import argparse
import json
from datetime import datetime, timezone

import numpy as np

from sentence_distance_corpus import (
    INDEX, PUBLIC, ROOT, aggregate_articles, aggregate_distances, digest, save_figures, write_json,
)

OUTPUT = INDEX.with_name("diverseLengthDistance.json")
FIGURES = ROOT / "frontend/public/research/sentence-distance-cohort"


def pair_distribution(details: list[dict], bin_count: int = 40) -> dict:
    """Equal article weights: average within-article proportions, not pooled counts."""
    if not details or bin_count < 1:
        raise ValueError("Need articles and a positive bin count")
    edges = np.linspace(-1, 1, bin_count + 1)
    shares, summaries, counts = [], [], []
    for detail in details:
        values = np.asarray(detail["similarities"], dtype=np.float64)
        if values.ndim != 1 or not len(values) or not np.all(np.isfinite(values)) or np.any(np.abs(values) > 1):
            raise ValueError("Pair similarities must be finite values in [-1, 1]")
        hist, _ = np.histogram(values, bins=edges)
        counts.append(hist)
        shares.append(hist / len(values))
        summaries.append({"id": detail["id"], "mean": float(np.mean(values)),
                          "median": float(np.median(values)), "q25": float(np.quantile(values, .25)),
                          "q75": float(np.quantile(values, .75)), "min": float(np.min(values)), "max": float(np.max(values))})
    average = np.mean(shares, axis=0)
    return {"weighting": "equal article weights; mean within-article proportions", "binCount": bin_count,
            "bins": [{"lower": float(edges[i]), "upper": float(edges[i + 1]), "share": float(average[i])}
                     for i in range(bin_count)],
            "articleSummaries": summaries, "pairCount": int(np.sum(counts))}


def save_distribution_figure(distribution: dict) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.ticker import PercentFormatter
    bins = distribution["bins"]
    fig, ax = plt.subplots(figsize=(10, 4), layout="constrained")
    ax.bar([r["lower"] for r in bins], [r["share"] for r in bins],
           width=2 / len(bins), align="edge", color="#879fb5", edgecolor="white")
    ax.set(xlim=(-1, 1), xlabel="Podobieństwo cosinusowe", ylabel="Średni udział par w artykule",
           title="DiverseSumm: rozkład podobieństw par zdań")
    ax.yaxis.set_major_formatter(PercentFormatter(1))
    ax.grid(axis="y", alpha=.2)
    fig.savefig(FIGURES / "pair-distribution.svg")
    plt.close(fig)


def build_cohort(source: dict, minimum: int, maximum: int, read_detail, bootstraps: int = 2000) -> dict:
    if minimum < 2 or maximum < minimum:
        raise ValueError("Require 2 <= min-sentences <= max-sentences")
    articles = [a for a in source["articles"] if minimum <= a["sentenceCount"] <= maximum]
    if not articles:
        raise ValueError("No articles in the requested sentence-count interval")
    details = [read_detail(a["id"]) for a in articles]
    for article, detail in zip(articles, details):
        if any(article[k] != detail[k] for k in ["id", "sentenceCount", "inputSha256"]):
            raise ValueError("Article details disagree with the source index; rerun the corpus study")
    # Keep every selected article at every displayed gap. Do not truncate the texts.
    common_gap = min(a["sentenceCount"] for a in articles) - 1
    distances = [r for r in aggregate_distances(details) if r["distance"] <= common_gap]
    if len(distances) != common_gap or any(r["articles"] != len(articles) for r in distances):
        raise ValueError("Incomplete distance statistics for the fixed cohort")
    result = dict(source)
    result.update({
        "generatedUtc": datetime.now(timezone.utc).isoformat(),
        "sourceGeneratedUtc": source["generatedUtc"],
        "selection": {"minSentences": minimum, "maxSentences": maximum, "sourceArticleCount": source["articleCount"],
                      "excludedByLength": source["articleCount"] - len(articles),
                      "rule": "Inclusive sentence-count interval; use all matches, without selecting by similarity."},
        "articles": articles, "articleCount": len(articles), "topicCount": len({a["topic"] for a in articles}),
        "sentenceCount": sum(a["sentenceCount"] for a in articles),
        "pairCount": sum(a["pairCount"] for a in articles),
        "truncatedSentenceCount": sum(a["truncatedSentenceCount"] for a in articles),
        "corpusFingerprint": digest(json.dumps([(a["source"], a["inputSha256"]) for a in articles])),
        "plotMaxDistance": common_gap, "distances": distances,
        "distribution": pair_distribution(details),
        "aggregate": aggregate_articles(articles, [d["permutation"] for d in details], source["seed"], bootstraps),
    })
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--min-sentences", type=int, default=40)
    parser.add_argument("--max-sentences", type=int, default=60)
    parser.add_argument("--bootstraps", type=int, default=2000)
    args = parser.parse_args()
    source = json.loads(INDEX.read_text(encoding="utf-8"))
    result = build_cohort(source, args.min_sentences, args.max_sentences,
                          lambda article_id: json.loads((PUBLIC / f"{article_id}.json").read_text(encoding="utf-8")),
                          args.bootstraps)
    FIGURES.mkdir(parents=True, exist_ok=True)
    save_figures(result, FIGURES)
    save_figures(result, FIGURES, common_only=True)
    save_distribution_figure(result["distribution"])
    for figure in FIGURES.glob("*.svg"):
        figure.write_text("\n".join(line.rstrip() for line in figure.read_text(encoding="utf-8").splitlines()) + "\n", encoding="utf-8")
    write_json(OUTPUT, result)
    print(json.dumps({k: result[k] for k in ["articleCount", "topicCount", "sentenceCount", "pairCount", "plotMaxDistance"]}))
    print(json.dumps({k: result["aggregate"][k] for k in ["observed", "expectedRandomMean", "differenceFromExpected"]}))


if __name__ == "__main__":
    main()
