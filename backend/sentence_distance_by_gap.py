"""Add distance-specific distributions to the existing fixed-cohort study.

Run: python backend/sentence_distance_by_gap.py
Reads saved scores only; does not change the existing study artifacts.
"""
import json
from datetime import datetime, timezone

import numpy as np

from sentence_distance_cohort import OUTPUT as COHORT, pair_distribution
from sentence_distance_corpus import PUBLIC, write_json

OUTPUT = COHORT.with_name("diverseGapDistributions.json")


def summarize_gap(details: list[dict], distance: int) -> dict:
    if not details or distance < 1:
        raise ValueError("Need articles and a positive distance")
    selected, values, weights = [], [], []
    for detail in details:
        n = detail["sentenceCount"]
        if distance >= n or len(detail["similarities"]) != n * (n - 1) // 2:
            raise ValueError("Every article must contain the selected distance and every pair")
        triangle = np.asarray(detail["similarities"], dtype=np.float64)
        starts = np.arange(n - distance, dtype=np.int64)
        offsets = starts * (2 * n - starts - 1) // 2 + distance - 1
        pairs = triangle[offsets]
        selected.append({"id": detail["id"], "similarities": pairs.tolist()})
        values.append(pairs)
        weights.append(np.full(len(pairs), 1 / (len(details) * len(pairs))))
    distribution = pair_distribution(selected)
    data = np.concatenate(values)
    probability = np.concatenate(weights)
    mean = float(np.sum(data * probability))
    std = float(np.sqrt(np.sum((data - mean) ** 2 * probability)))
    order = np.argsort(data)
    cumulative = np.cumsum(probability[order])
    cumulative /= cumulative[-1]
    quantiles = [float(data[order[min(len(data) - 1, np.searchsorted(cumulative, p))]]) for p in [.25, .5, .75]]
    return {
        "distance": distance, "articleCount": len(details), "pairCount": distribution["pairCount"],
        "bins": distribution["bins"], "mean": mean, "std": std,
        "q25": quantiles[0], "median": quantiles[1], "q75": quantiles[2],
    }


def main() -> None:
    cohort = json.loads(COHORT.read_text(encoding="utf-8"))
    details = []
    for article in cohort["articles"]:
        detail = json.loads((PUBLIC / f'{article["id"]}.json').read_text(encoding="utf-8"))
        if detail["inputSha256"] != article["inputSha256"]:
            raise ValueError("Article scores disagree with the fixed-cohort index")
        details.append(detail)
    result = {
        "generatedUtc": datetime.now(timezone.utc).isoformat(),
        "corpusFingerprint": cohort["corpusFingerprint"], "articleIds": [d["id"] for d in details],
        "weighting": "equal article weights; within each article equal weights for pairs at the selected distance",
        "quantiles": "inverse weighted empirical CDF; no interpolation",
        "distances": [summarize_gap(details, gap) for gap in range(1, cohort["plotMaxDistance"] + 1)],
    }
    write_json(OUTPUT, result)
    print(f'Saved {len(result["distances"])} distributions for {len(details)} articles to {OUTPUT}')


if __name__ == "__main__":
    main()
