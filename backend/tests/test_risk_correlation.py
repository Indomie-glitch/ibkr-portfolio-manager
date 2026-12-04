"""Covariance and correlation (#103), with returns small enough to check by hand.

A = +2%, 0%, −2% and B = +1%, +1%, −2%. Both average 0, so
var(A) = (0.02² + 0 + 0.02²) / 2 = 0.0004, var(B) = (0.01² + 0.01² + 0.02²) / 2 = 0.0003,
cov(A, B) = (0.02 × 0.01 + 0 × 0.01 + 0.02 × 0.02) / 2 = 0.0003,
corr = 0.0003 / √(0.0004 × 0.0003) = 3 / √12 = 0.866.
"""
import math
import unittest
from datetime import date

import numpy as np

import risk
import risk_data
import risk_sections

A = [0.02, 0.0, -0.02]
B = [0.01, 0.01, -0.02]


class CorrelationMathsTests(unittest.TestCase):
    def test_covariance(self):
        cov = risk.covariance(np.column_stack([A, B]))
        np.testing.assert_allclose(cov, [[0.0004, 0.0003], [0.0003, 0.0003]], atol=1e-12)

    def test_correlation(self):
        corr = risk.correlation(np.column_stack([A, B]))
        self.assertAlmostEqual(corr[0, 1], 3 / math.sqrt(12), places=9)
        self.assertEqual(corr[0, 0], 1.0)

    def test_perfectly_together_and_perfectly_opposite(self):
        corr = risk.correlation(np.column_stack([A, [2 * a for a in A], [-a for a in A]]))
        self.assertAlmostEqual(corr[0, 1], 1.0)
        self.assertAlmostEqual(corr[0, 2], -1.0)

    def test_a_holding_that_never_moved(self):
        corr = risk.correlation(np.column_stack([A, [0.0, 0.0, 0.0]]))
        self.assertEqual(corr[0, 1], 0.0)
        self.assertEqual(corr[1, 1], 1.0)

    def test_same_direction_counts_only_days_both_moved(self):
        # Day 2: A didn't move, so it isn't counted. Days 1 and 3: same way. 2 of 2.
        self.assertEqual(risk.same_direction_share(A, B), 1.0)
        # Up/up, up/down, down/down, down/up: half the days
        self.assertEqual(risk.same_direction_share([1, 1, -1, -1], [1, -1, -1, 1]), 0.5)
        self.assertIsNone(risk.same_direction_share([0, 0], [1, -1]))

    def test_pairs(self):
        self.assertEqual(risk.pairs([[1, 0.5, 0.2], [0.5, 1, -0.1], [0.2, -0.1, 1]]),
                         [(0, 1, 0.5), (0, 2, 0.2), (1, 2, -0.1)])


def inputs(columns, symbols):
    returns = np.column_stack(columns)
    n = returns.shape[1]
    return risk_data.RiskInputs(
        period="1Y", start=date(2025, 10, 19), base_date=date(2026, 10, 13), dates=[date(2026, 10, 14 + i) for i in range(len(returns))],
        holdings=[{"con_id": i, "symbol": s} for i, s in enumerate(symbols)],
        returns=returns, local_returns=returns, weights=np.full(n, 1 / n),
        benchmark_returns={}, fx_returns={"USD": np.zeros(len(returns))}, benchmarks={},
    )


class CorrelationSectionTests(unittest.TestCase):
    def test_section(self):
        C = [-a for a in A]
        section = risk_sections.correlation_section(inputs([A, B, C], ["AAA", "BBB", "CCC"]))
        self.assertEqual(section["symbols"], ["AAA", "BBB", "CCC"])
        self.assertEqual(section["matrix"][0][1], 0.866)
        self.assertEqual(section["most_related"]["a"], "AAA")
        self.assertEqual(section["most_related"]["b"], "BBB")
        self.assertEqual(section["least_related"]["correlation"], -1.0)  # AAA and CCC
        self.assertEqual(section["least_related"]["same_direction"], 0.0)
        # B moved 0.0003 / 0.0004 = 0.75% for each 1% A moved; C exactly opposite
        self.assertEqual(section["pairs"][0]["b_per_a"], 0.75)
        self.assertEqual(section["least_related"]["b_per_a"], -1.0)
        # (0.866 − 1 − 0.866) / 3
        self.assertAlmostEqual(section["average"], -0.333, places=3)

    def test_one_holding_has_no_pairs(self):
        section = risk_sections.correlation_section(inputs([A], ["AAA"]))
        self.assertEqual(section["matrix"], [[1.0]])
        self.assertIsNone(section["most_related"])
        self.assertIsNone(section["average"])


# Five holdings in a mixed order: banks B1 (0) and B2 (2) correlate 0.8, miners M1 (1) and M2 (3)
# 0.6, banks with miners 0.1, and X (4) 0 with everything. Distances (1 − correlation):
# B1–B2 0.2, M1–M2 0.4, bank–miner 0.9, X 1.0.
#  1. join B1 and B2 (0.2)   2. join M1 and M2 (0.4)
#  3. banks with miners: average of four 0.9s = 0.9 (vs X: 1.0)   4. add X (1.0)
# Order: B1, B2, M1, M2, X. Groups: banks (0.8) and miners (0.6); all four together average
# (0.8 + 0.6 + 4 × 0.1) / 6 = 0.3, under 0.5, so they're two groups.
FIVE = np.array([
    [1.0, 0.1, 0.8, 0.1, 0.0],
    [0.1, 1.0, 0.1, 0.6, 0.0],
    [0.8, 0.1, 1.0, 0.1, 0.0],
    [0.1, 0.6, 0.1, 1.0, 0.0],
    [0.0, 0.0, 0.0, 0.0, 1.0],
])


class ClusterTests(unittest.TestCase):
    def test_order_puts_groups_together(self):
        order, merges = risk.cluster(FIVE)
        self.assertEqual(order, [0, 2, 1, 3, 4])
        self.assertEqual([m for m, _ in merges], [[0, 2], [1, 3], [0, 2, 1, 3], [0, 2, 1, 3, 4]])
        np.testing.assert_allclose([d for _, d in merges], [0.2, 0.4, 0.9, 1.0])

    def test_groups(self):
        groups = risk.correlation_groups(FIVE)
        self.assertEqual([m for m, _ in groups], [[0, 2], [1, 3]])
        np.testing.assert_allclose([avg for _, avg in groups], [0.8, 0.6])
        # Raising the bar to 0.7 leaves only the banks
        self.assertEqual([m for m, _ in risk.correlation_groups(FIVE, minimum=0.7)], [[0, 2]])

    def test_the_largest_group_is_kept_not_the_pairs_inside_it(self):
        # A–B 0.9, A–C and B–C 0.6: A and B join first, then C; all three average 0.7
        corr = np.array([[1, 0.9, 0.6], [0.9, 1, 0.6], [0.6, 0.6, 1]])
        groups = risk.correlation_groups(corr)
        self.assertEqual(len(groups), 1)
        self.assertEqual(groups[0][0], [0, 1, 2])
        self.assertAlmostEqual(groups[0][1], 0.7)

    def test_nothing_moves_together(self):
        self.assertEqual(risk.correlation_groups(np.eye(3)), [])
        self.assertEqual(risk.cluster(np.eye(3))[0], [0, 1, 2])
        self.assertEqual(risk.cluster(np.eye(1))[0], [0])

    def test_average_correlation(self):
        self.assertAlmostEqual(risk.average_correlation(FIVE, [0, 1, 2, 3]), 0.3)
        self.assertIsNone(risk.average_correlation(FIVE, [4]))


class SectorsLabelTests(unittest.TestCase):
    def label(self, *sectors):
        return risk_sections.sectors_label([{"sector": s} for s in sectors])

    def test_labels(self):
        self.assertEqual(self.label("Financial Services", "Financial Services", "Basic Materials"), "Financials")
        self.assertEqual(self.label("Financial Services", "Basic Materials"), "Financials and Materials")
        self.assertEqual(self.label("Basic Materials", "Energy", "Energy", "Technology"), "Energy and Materials")
        # Unknown sectors count against a majority but are never named
        self.assertEqual(self.label("Energy", None, None), "Energy")
        self.assertEqual(self.label("Energy", "Energy", None, None), "Energy")
        self.assertIsNone(self.label(None, None))


class ClusteredSectionTests(unittest.TestCase):
    def test_section_orders_and_names_groups(self):
        # Three day patterns that don't move together at all (each pair's products add to 0):
        # banks follow one, miners another, X the third, so banks correlate 1 with each other,
        # miners 1, and everything else 0
        banks, miners, other = [0.01, 0.01, -0.01, -0.01], [0.01, -0.01, 0.01, -0.01], [0.01, -0.01, -0.01, 0.01]
        double = [2 * v for v in miners]
        data = inputs([banks, miners, banks, double, other], ["B1", "M1", "B2", "M2", "X"])
        data.holdings = [{**h, "sector": s} for h, s in zip(
            data.holdings, ["Financial Services", "Basic Materials", "Financial Services", "Basic Materials", None])]
        data.weights = np.array([0.1, 0.4, 0.2, 0.25, 0.05])
        section = risk_sections.correlation_section(data)
        self.assertEqual(section["by_weight"], ["M1", "M2", "B2", "B1", "X"])
        self.assertEqual(section["order"], ["B1", "B2", "M1", "M2", "X"])
        self.assertEqual(section["groups"], [
            {"name": "Financials", "symbols": ["B1", "B2"], "average": 1.0},
            {"name": "Materials", "symbols": ["M1", "M2"], "average": 1.0},
        ])

if __name__ == "__main__":
    unittest.main()
