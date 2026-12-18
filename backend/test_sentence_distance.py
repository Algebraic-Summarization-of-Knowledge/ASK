import unittest
import hashlib
import json

import numpy as np

from sentence_distance import ARTICLE, OUTPUT, article_sentences, summarize, matrix_from_report, permutation_control


class SentenceDistanceTests(unittest.TestCase):
    def test_shuffle_preserves_pairs_and_expected_mean(self):
        from itertools import permutations
        matrix = np.array([[1, .9, .2, -.1], [.9, 1, .3, -.2], [.2, .3, 1, .8], [-.1, -.2, .8, 1]])
        exact = [np.mean([matrix[a, b] for a, b in zip(order, order[1:])]) for order in permutations(range(4))]
        result = permutation_control(matrix, runs=100, seed=7)
        self.assertAlmostEqual(result["expectedRandomMean"], np.mean(exact))
        self.assertAlmostEqual(result["observed"], (.9 + .3 + .8) / 3)
        self.assertEqual(result, permutation_control(matrix, runs=100, seed=7))
        count = sum(value >= result["observed"] - 1e-12 for value in result["means"])
        self.assertEqual(result["pMonteCarlo"], (count + 1) / 101)

    def test_ties_count_in_upper_tail(self):
        result = permutation_control(np.full((4, 4), .3), runs=50)
        self.assertEqual(result["exceedances"], 50)
        self.assertEqual(result["pMonteCarlo"], 1)

    def test_sentences_preserve_abbreviations_numbers_and_closing_quotes(self):
        text = 'Mr. Smith met U.S. officials on Oct. 19. He said, “This is 0.75.” Then he left.'
        self.assertEqual(article_sentences(text), [
            'Mr. Smith met U.S. officials on Oct. 19.', 'He said, “This is 0.75.”', 'Then he left.',
        ])

    def test_unique_pairs_distances_and_known_cosines(self):
        result = summarize(np.array([[2, 0], [1, 0], [0, 3], [-1, 0]]))
        self.assertEqual(result["pairCount"], 6)
        self.assertEqual([r["count"] for r in result["distances"]], [3, 2, 1])
        self.assertEqual([r["mean"] for r in result["distances"]], [1 / 3, -.5, -1])
        self.assertTrue(all(p["i"] < p["j"] and p["distance"] == p["j"] - p["i"] for p in result["pairs"]))
        self.assertEqual(result["farMean"], -2 / 3)

    def test_zero_vectors_and_too_short_input_are_rejected(self):
        for vectors in [np.array([[1, 0]]), np.array([[0, 0], [1, 0]])]:
            with self.assertRaises(ValueError):
                summarize(vectors)

    def test_saved_report_agrees_with_source_and_contains_every_unique_pair(self):
        for article_path, output_path in [
            (ARTICLE, OUTPUT),
            (ARTICLE.with_name("astronauts_article.json"), OUTPUT.with_name("astronautsDistance.json")),
        ]:
            with self.subTest(article=article_path.name):
                article = json.loads(article_path.read_text(encoding="utf-8"))
                result = json.loads(output_path.read_text(encoding="utf-8"))
                self.assertEqual(result["sentences"], article_sentences(article["text"]))
                self.assertEqual(result["inputSha256"], hashlib.sha256(article["text"].encode()).hexdigest())
                control = result["permutation"]
                self.assertEqual(control, permutation_control(matrix_from_report(result), control["runs"], control["seed"]))
                n = len(result["sentences"])
                self.assertEqual(len(result["pairs"]), n * (n - 1) // 2)
                self.assertEqual({(p["i"], p["j"]) for p in result["pairs"]},
                                 {(i, j) for i in range(n) for j in range(i + 1, n)})
                for row in result["distances"]:
                    pairs = [p for p in result["pairs"] if p["j"] - p["i"] == row["distance"]]
                    self.assertEqual(row["count"], n - row["distance"])
                    self.assertAlmostEqual(row["mean"], sum(p["similarity"] for p in pairs) / len(pairs))



if __name__ == "__main__":
    unittest.main()
