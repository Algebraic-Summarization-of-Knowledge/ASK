import json
import unittest

from sentence_distance_cohort import OUTPUT, build_cohort, pair_distribution
from sentence_distance_corpus import INDEX, PUBLIC


class FixedCohortTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = json.loads(INDEX.read_text(encoding="utf-8"))

    @staticmethod
    def detail(article_id):
        return json.loads((PUBLIC / f"{article_id}.json").read_text(encoding="utf-8"))

    def test_inclusive_selection_and_constant_membership_at_every_gap(self):
        result = build_cohort(self.source, 40, 60, self.detail, bootstraps=10)
        expected = [a for a in self.source["articles"] if 40 <= a["sentenceCount"] <= 60]
        self.assertEqual(result["articles"], expected)
        self.assertEqual(result["plotMaxDistance"], min(a["sentenceCount"] for a in expected) - 1)
        self.assertTrue(all(r["articles"] == len(expected) for r in result["distances"]))
        for row in result["distances"]:
            self.assertEqual(row["pairs"], sum(a["sentenceCount"] - row["distance"] for a in expected))
        # No truncation: whole-article sentence/pair counts are retained.
        self.assertEqual(result["sentenceCount"], sum(a["sentenceCount"] for a in expected))
        self.assertEqual(result["pairCount"], sum(a["pairCount"] for a in expected))

    def test_distribution_uses_equal_article_weights_and_includes_endpoints(self):
        distribution = pair_distribution([
            {"id": "short", "similarities": [-1]},
            {"id": "long", "similarities": [1] * 9},
        ])
        self.assertEqual(distribution["bins"][0]["share"], .5)
        self.assertEqual(distribution["bins"][-1]["share"], .5)
        self.assertAlmostEqual(sum(b["share"] for b in distribution["bins"]), 1)
        self.assertEqual(distribution["pairCount"], 10)
        self.assertEqual(distribution["articleSummaries"][0]["median"], -1)
        self.assertEqual(distribution["articleSummaries"][1]["median"], 1)

    def test_invalid_or_empty_ranges_are_rejected(self):
        for minimum, maximum in [(1, 60), (60, 40), (10000, 10001)]:
            with self.subTest(minimum=minimum, maximum=maximum), self.assertRaises(ValueError):
                build_cohort(self.source, minimum, maximum, self.detail)

    def test_saved_result_matches_selected_article_statistics(self):
        saved = json.loads(OUTPUT.read_text(encoding="utf-8"))
        selection = saved["selection"]
        expected = build_cohort(self.source, selection["minSentences"], selection["maxSentences"], self.detail,
                                saved["aggregate"]["bootstrap"]["runs"])
        saved.pop("generatedUtc")
        expected.pop("generatedUtc")
        self.assertEqual(saved, expected)


if __name__ == "__main__":
    unittest.main()
