"""Fixed cohort of similarly long DiverseSumm articles, using existing scores.

Run: python backend/sentence_distance_cohort.py --min-sentences 40 --max-sentences 60
"""
import argparse
import json
from datetime import datetime, timezone

from sentence_distance_corpus import (
    INDEX, PUBLIC, ROOT, aggregate_articles, aggregate_distances, digest, save_figures, write_json,
)

OUTPUT = INDEX.with_name("diverseLengthDistance.json")
FIGURES = ROOT / "frontend/public/research/sentence-distance-cohort"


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
    write_json(OUTPUT, result)
    print(json.dumps({k: result[k] for k in ["articleCount", "topicCount", "sentenceCount", "pairCount", "plotMaxDistance"]}))
    print(json.dumps({k: result["aggregate"][k] for k in ["observed", "expectedRandomMean", "differenceFromExpected"]}))


if __name__ == "__main__":
    main()
