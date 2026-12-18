"""Sentence distance study on the existing local DiverseSumm corpus.

Run: python backend/sentence_distance_corpus.py
No download or modification of corpus/. Embeddings are cached by content and model.
"""
import argparse
import hashlib
import importlib.metadata
import inspect
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from sentence_distance import (
    MODEL, PERMUTATIONS, PERMUTATION_SEED, ROOT, article_sentences,
    matrix_from_report, permutation_control, summarize,
)
from context_windows import ABBREV, INITIAL

PUBLIC = ROOT / "frontend/public/research/sentence-distance"
INDEX = ROOT / "frontend/src/researchData/diverseDistance.json"
CACHE = ROOT / "data/sentence-distance"


def digest(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def write_json(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    temporary.replace(path)


def load_articles(corpus: Path) -> tuple[list[dict], list[dict]]:
    """Use the declared manifest, retain its order, remove exact text duplicates."""
    manifest = json.loads((corpus / "topics.json").read_text(encoding="utf-8"))
    articles, skipped, seen = [], [], {}
    for topic in manifest:
        for name in topic["articles"]:
            path = corpus / topic["folder"] / name
            if not path.resolve().is_relative_to(corpus.resolve()):
                raise ValueError(f"Path outside corpus: {path}")
            data = json.loads(path.read_text(encoding="utf-8"))
            text = str(data.get("text") or "")
            source = path.relative_to(corpus).as_posix()
            normalized_hash = digest(" ".join(text.split()))
            sentences = article_sentences(text)
            if normalized_hash in seen:
                skipped.append({"source": source, "reason": "duplicate text", "duplicateOf": seen[normalized_hash]})
                continue
            if len(sentences) < 2:
                skipped.append({"source": source, "reason": "fewer than two sentences"})
                continue
            seen[normalized_hash] = source
            articles.append({
                "id": digest(source)[:20], "topic": topic["folder"], "source": source,
                "title": data.get("title") or name, "sentences": sentences,
                "inputSha256": digest(text), "normalizedTextSha256": normalized_hash,
            })
    if not articles:
        raise ValueError("No eligible articles in corpus/topics.json")
    return articles, skipped


def aggregate_articles(articles: list[dict], controls: list[dict], seed: int, bootstraps: int = 2000) -> dict:
    """Equal article weights; whole-topic bootstrap; joint within-article shuffles."""
    if not articles or len(articles) != len(controls) or bootstraps < 1:
        raise ValueError("Need matching nonempty articles/controls and positive bootstrap count")
    lengths = {len(c["means"]) for c in controls}
    if len(lengths) != 1 or not next(iter(lengths)):
        raise ValueError("All articles must use the same positive permutation count")
    observed = float(np.mean([c["observed"] for c in controls]))
    expected = float(np.mean([c["expectedRandomMean"] for c in controls]))
    means = np.mean([c["means"] for c in controls], axis=0)
    exceedances = int(np.sum(means >= observed - 1e-12))
    groups = defaultdict(list)
    for article, control in zip(articles, controls):
        groups[article["topic"]].append(control["differenceFromExpected"])
    totals = np.array([sum(values) for values in groups.values()])
    counts = np.array([len(values) for values in groups.values()])
    rng = np.random.default_rng(np.random.SeedSequence([seed, 1]))
    draws = rng.integers(0, len(groups), size=(bootstraps, len(groups)))
    effects = np.sum(totals[draws], axis=1) / np.sum(counts[draws], axis=1)
    return {
        "observed": observed, "expectedRandomMean": expected,
        "differenceFromExpected": observed - expected,
        "randomMean": float(np.mean(means)), "q025": float(np.quantile(means, .025)),
        "q975": float(np.quantile(means, .975)), "means": means.tolist(),
        "runs": len(means), "exceedances": exceedances,
        "pMonteCarlo": (exceedances + 1) / (len(means) + 1),
        "positiveEffectArticles": sum(c["differenceFromExpected"] > 0 for c in controls),
        "bootstrap": {"runs": bootstraps, "unit": "topic", "seedStream": [seed, 1],
                      "low": float(np.quantile(effects, .025)), "high": float(np.quantile(effects, .975)),
                      "method": "percentile; resample whole topics, article-weighted ratio"},
    }


def aggregate_distances(reports: list[dict]) -> list[dict]:
    groups = defaultdict(list)
    for report in reports:
        for row in report["distances"]:
            groups[row["distance"]].append(row)
    return [{
        "distance": gap, "articles": len(rows), "pairs": sum(r["count"] for r in rows),
        "mean": float(np.mean([r["mean"] for r in rows])),
        "q25": float(np.quantile([r["mean"] for r in rows], .25)),
        "q75": float(np.quantile([r["mean"] for r in rows], .75)),
    } for gap, rows in sorted(groups.items())]


def save_figures(report: dict, directory: Path, common_only: bool = False) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from sentence_distance import save_permutation_figure

    rows = [r for r in report["distances"] if not common_only or r["articles"] * 2 >= report["articleCount"]]
    x = [r["distance"] for r in rows]
    fig, (ax, counts) = plt.subplots(2, 1, figsize=(10, 5.4), sharex=True,
                                   gridspec_kw={"height_ratios": [4, 1]}, layout="constrained")
    ax.fill_between(x, [r["q25"] for r in rows], [r["q75"] for r in rows],
                    color="#dbe5ef", label="25.-75. percentyl średnich artykułów")
    ax.plot(x, [r["mean"] for r in rows], color="#254b70", label="Średnia po artykułach")
    ax.set(ylabel="Podobieństwo cosinusowe", ylim=(-1, 1), title="DiverseSumm: podobieństwo a odległość zdań")
    ax.grid(axis="y", alpha=.2)
    ax.legend(frameon=False, loc="lower left")
    counts.bar(x, [r["articles"] for r in rows], color="#8798a8", width=.9)
    counts.set(xlabel="Odległość w zdaniach", ylabel="Artykuły", xlim=(.5, len(rows) + .5))
    fig.savefig(directory / ("distance-common.svg" if common_only else "distance.svg"))
    plt.close(fig)
    if common_only:
        return
    # This is the distribution of the equal-article mean, not pooled sentence pairs.
    save_permutation_figure({
        "permutation": report["aggregate"],
        "permutationTitle": f'DiverseSumm: {report["aggregate"]["runs"]} prób losowej kolejności',
        "permutationXLabel": "Średnie podobieństwo sąsiadów, uśrednione po artykułach",
    }, directory / "permutation.svg")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--corpus", type=Path, default=ROOT / "corpus")
    parser.add_argument("--permutations", type=int, default=PERMUTATIONS)
    parser.add_argument("--seed", type=int, default=PERMUTATION_SEED)
    parser.add_argument("--bootstraps", type=int, default=2000)
    args = parser.parse_args()
    if args.permutations < 1 or args.bootstraps < 1 or args.seed < 0:
        parser.error("permutations/bootstraps must be positive and seed nonnegative")
    import torch
    torch.set_num_threads(min(4, torch.get_num_threads()))
    from embeddings import _get_model, embed_texts
    from huggingface_hub import try_to_load_from_cache
    model = _get_model()
    config = try_to_load_from_cache(MODEL, "config.json")
    revision = getattr(model._first_module().auto_model.config, "_commit_hash", None)
    revision = revision or (Path(config).parent.name if isinstance(config, str) else None)
    if not revision:
        raise ValueError("Cannot identify model revision for reproducible embedding cache")
    versions = {name: importlib.metadata.version(name) for name in ["numpy", "sentence-transformers", "torch", "transformers"]}
    pipeline = digest(inspect.getsource(article_sentences) + ABBREV.pattern + INITIAL.pattern)
    articles, skipped = load_articles(args.corpus)
    reports, controls, summaries = [], [], []
    PUBLIC.mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    for index, article in enumerate(articles):
        sentences = article["sentences"]
        cache_key = digest(json.dumps([sentences, MODEL, revision, versions, model.max_seq_length]))
        cached = CACHE / f"{cache_key}.npz"
        if cached.exists():
            with np.load(cached, allow_pickle=False) as data:
                vectors = data["vectors"]
        else:
            vectors = embed_texts(sentences)
            np.savez_compressed(cached, vectors=vectors)
        report = summarize(vectors)
        matrix = matrix_from_report(report)
        # Stable independent stream per source, unchanged if the corpus is extended/reordered.
        stream = np.random.SeedSequence([args.seed, int(article["id"][:16], 16)])
        article_seed = int(stream.generate_state(1, dtype=np.uint32)[0])
        control = permutation_control(matrix, args.permutations, article_seed)
        lengths = [len(model.tokenizer.encode(s, add_special_tokens=True)) for s in sentences]
        report.update(article)
        report.update({"permutation": control, "truncatedSentenceCount": sum(n > model.max_seq_length for n in lengths)})
        reports.append({"distances": report["distances"]})
        controls.append(control)
        summaries.append({
            key: report[key] for key in ["id", "topic", "source", "title", "inputSha256", "normalizedTextSha256",
                                       "sentenceCount", "pairCount", "adjacentMean", "farMean", "farDistance", "truncatedSentenceCount"]
        } | {"effect": control["differenceFromExpected"], "expectedRandomMean": control["expectedRandomMean"],
             "pMonteCarlo": control["pMonteCarlo"], "seed": article_seed})
        # Triangular similarities retain full precision and avoid repeating pair indices.
        report["similarities"] = [p["similarity"] for p in report.pop("pairs")]
        write_json(PUBLIC / f'{article["id"]}.json', report)
        print(f'{index + 1}/{len(articles)} | {len(sentences)} sentences | {article["source"]}', flush=True)
    result = {
        "schemaVersion": 1, "dataset": "DiverseSumm (local corpus/topics.json)",
        "generatedUtc": datetime.now(timezone.utc).isoformat(), "model": MODEL, "modelRevision": revision,
        "maxSequenceLength": model.max_seq_length, "versions": versions, "segmentationSha256": pipeline,
        "manifestSha256": hashlib.sha256((args.corpus / "topics.json").read_bytes()).hexdigest(),
        "corpusFingerprint": digest(json.dumps([(a["source"], a["inputSha256"]) for a in articles])),
        "seed": args.seed, "permutations": args.permutations, "articles": summaries, "skipped": skipped,
        "articleCount": len(articles), "topicCount": len({a["topic"] for a in articles}),
        "sentenceCount": sum(a["sentenceCount"] for a in summaries), "pairCount": sum(a["pairCount"] for a in summaries),
        "truncatedSentenceCount": sum(a["truncatedSentenceCount"] for a in summaries),
        "distances": aggregate_distances(reports),
        "aggregate": aggregate_articles(articles, controls, args.seed, args.bootstraps),
    }
    # Publish the index last, after all detail files/figures are ready.
    result["plotMaxDistance"] = max(r["distance"] for r in result["distances"] if r["articles"] * 2 >= result["articleCount"])
    save_figures(result, PUBLIC)
    save_figures(result, PUBLIC, common_only=True)
    write_json(INDEX, result)
    print(json.dumps({k: result[k] for k in ["articleCount", "topicCount", "sentenceCount", "pairCount"]}), flush=True)
    print(json.dumps({k: result["aggregate"][k] for k in ["observed", "expectedRandomMean", "differenceFromExpected", "pMonteCarlo", "bootstrap"]}), flush=True)


if __name__ == "__main__":
    main()
