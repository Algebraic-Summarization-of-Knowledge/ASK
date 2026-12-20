import json
import unittest

import numpy as np

from sentence_distance_by_gap import OUTPUT, COHORT, summarize_gap


class GapDistributionTests(unittest.TestCase):
    def test_selects_diagonal_from_packed_triangle(self):
        # (0,1), (0,2), (0,3), (1,2), (1,3), (2,3)
        article = {"id": "a", "sentenceCount": 4, "similarities": [.1, .2, .3, .4, .5, .6]}
        self.assertAlmostEqual(summarize_gap([article], 1)["mean"], (.1 + .4 + .6) / 3)
        self.assertAlmostEqual(summarize_gap([article], 2)["mean"], (.2 + .5) / 2)
        self.assertAlmostEqual(summarize_gap([article], 3)["mean"], .3)

    def test_article_weights_and_pair_spread(self):
        articles = [
            {"id": "a", "sentenceCount": 2, "similarities": [-1]},
            {"id": "b", "sentenceCount": 3, "similarities": [1, 0, 1]},
        ]
        row = summarize_gap(articles, 1)
        self.assertAlmostEqual(row["mean"], 0)
        self.assertAlmostEqual(row["std"], 1)
        self.assertEqual(row["bins"][0]["share"], .5)
        self.assertEqual(row["bins"][-1]["share"], .5)
        self.assertAlmostEqual(sum(b["share"] for b in row["bins"]), 1)
        self.assertEqual(row["q25"], -1)
        self.assertEqual(row["q75"], 1)

    def test_missing_distance_is_rejected(self):
        with self.assertRaises(ValueError):
            summarize_gap([{"id": "a", "sentenceCount": 2, "similarities": [.3]}], 2)

    def test_saved_distributions_match_cohort_means_and_counts(self):
        report = json.loads(OUTPUT.read_text(encoding="utf-8"))
        cohort = json.loads(COHORT.read_text(encoding="utf-8"))
        self.assertEqual(report["corpusFingerprint"], cohort["corpusFingerprint"])
        self.assertEqual(report["articleIds"], [a["id"] for a in cohort["articles"]])
        for row, expected in zip(report["distances"], cohort["distances"], strict=True):
            self.assertAlmostEqual(row["mean"], expected["mean"])
            self.assertEqual(row["pairCount"], expected["pairs"])
            self.assertEqual(row["articleCount"], cohort["articleCount"])
            self.assertAlmostEqual(sum(b["share"] for b in row["bins"]), 1)
            self.assertLessEqual(row["q25"], row["median"])
            self.assertLessEqual(row["median"], row["q75"])


if __name__ == "__main__":
    unittest.main()
