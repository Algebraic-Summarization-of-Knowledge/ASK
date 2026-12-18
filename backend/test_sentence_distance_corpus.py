import json
import tempfile
import unittest
from pathlib import Path

import numpy as np

from sentence_distance_corpus import (
    INDEX, PUBLIC, ROOT, aggregate_articles, aggregate_distances, load_articles,
)


class CorpusDistanceTests(unittest.TestCase):
    def test_equal_article_weights_not_pair_weights(self):
        rows = aggregate_distances([
            {"distances": [{"distance": 1, "mean": .8, "count": 100}]},
            {"distances": [{"distance": 1, "mean": .2, "count": 2},
                           {"distance": 2, "mean": .4, "count": 1}]},
        ])
        self.assertAlmostEqual(rows[0]["mean"], .5)
        self.assertEqual(rows[0]["articles"], 2)
        self.assertEqual(rows[0]["pairs"], 102)
        self.assertEqual(rows[1]["articles"], 1)

    def test_joint_shuffles_and_topic_bootstrap_preserve_articles_together(self):
        articles = [{"topic": "same"}, {"topic": "same"}]
        controls = [
            {"observed": .8, "expectedRandomMean": .2, "differenceFromExpected": .6, "means": [.1, .2, .3]},
            {"observed": .4, "expectedRandomMean": .2, "differenceFromExpected": .2, "means": [.3, .2, .1]},
        ]
        result = aggregate_articles(articles, controls, seed=7, bootstraps=100)
        self.assertEqual(result, aggregate_articles(articles, controls, seed=7, bootstraps=100))
        np.testing.assert_allclose(result["means"], [.2, .2, .2])
        self.assertAlmostEqual(result["observed"], .6)
        self.assertEqual(result["pMonteCarlo"], .25)
        self.assertAlmostEqual(result["bootstrap"]["low"], .4)
        self.assertAlmostEqual(result["bootstrap"]["high"], .4)

    def test_manifest_duplicates_and_short_texts_are_audited(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "topic").mkdir()
            manifest = [{"folder": "topic", "articles": ["a.json", "b.json", "c.json"]}]
            (root / "topics.json").write_text(json.dumps(manifest), encoding="utf-8")
            for name, text in [("a", "First sentence. Second sentence."),
                               ("b", "First sentence.\n\nSecond sentence."), ("c", "Only one.")]:
                (root / "topic" / f"{name}.json").write_text(json.dumps({"text": text}), encoding="utf-8")
            articles, skipped = load_articles(root)
            self.assertEqual(len(articles), 1)
            self.assertEqual([x["reason"] for x in skipped], ["duplicate text", "fewer than two sentences"])
            self.assertEqual(skipped[0]["duplicateOf"], "topic/a.json")

    def test_saved_corpus_details_and_aggregate_agree(self):
        result = json.loads(INDEX.read_text(encoding="utf-8"))
        sources, skipped = load_articles(ROOT / "corpus")
        self.assertEqual(result["skipped"], skipped)
        self.assertEqual([a["source"] for a in result["articles"]], [a["source"] for a in sources])
        controls, distances = [], []
        for summary, source in zip(result["articles"], sources):
            detail = json.loads((PUBLIC / f'{summary["id"]}.json').read_text(encoding="utf-8"))
            self.assertEqual(detail["inputSha256"], source["inputSha256"])
            self.assertEqual(detail["sentences"], source["sentences"])
            n = detail["sentenceCount"]
            self.assertEqual(len(detail["similarities"]), n * (n - 1) // 2)
            # Reconstruct the triangle independently from the UI index formula.
            matrix = np.eye(n)
            upper = np.triu_indices(n, k=1)
            matrix[upper] = detail["similarities"]
            self.assertAlmostEqual(np.mean(matrix.diagonal(1)), summary["adjacentMean"])
            self.assertAlmostEqual(np.mean(detail["similarities"]), summary["expectedRandomMean"])
            for row in detail["distances"]:
                self.assertEqual(row["count"], n - row["distance"])
                self.assertAlmostEqual(row["mean"], np.mean(matrix.diagonal(row["distance"])))
            for i, j in [(0, n - 1), (n // 2, n - 1), (n - 2, n - 1)]:
                offset = i * (2 * n - i - 1) // 2 + j - i - 1
                self.assertEqual(detail["similarities"][offset], matrix[i, j])
            controls.append(detail["permutation"])
            distances.append({"distances": detail["distances"]})
        aggregate = aggregate_articles(sources, controls, result["seed"], result["aggregate"]["bootstrap"]["runs"])
        self.assertEqual(result["aggregate"], aggregate)
        self.assertEqual(result["distances"], aggregate_distances(distances))
        self.assertEqual(result["sentenceCount"], sum(a["sentenceCount"] for a in result["articles"]))
        self.assertEqual(result["pairCount"], sum(a["pairCount"] for a in result["articles"]))


if __name__ == "__main__":
    unittest.main()
