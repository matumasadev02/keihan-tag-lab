import tempfile
import unittest

from final_b_synthetic_analysis import analyze
from final_b_synthetic_store import PROTOCOL, SyntheticStore


class Intervals(unittest.TestCase):
    def test_recovery(self):
        with tempfile.TemporaryDirectory() as root:
            store = SyntheticStore(root, dict(protocolHash=PROTOCOL, commit="fixture",
                                             node="fixture", platform="fixture", arch="fixture"))
            keys = list(store.groups)
            for key in keys[:-1]:
                store.save(key)
            partial = analyze(store)
            self.assertIsNone(partial["thresholds"])
            self.assertEqual(partial["completeSeedBlocks"], 127)
            self.assertTrue(all(v["ci95"] is None for v in partial["pooled"]))
            store.save(keys[-1])
            result = analyze(store)
            self.assertTrue(result["finalLocked"])
            self.assertFalse(result["authorization"])
            self.assertEqual(result["completeSeedBlocks"], 128)
            self.assertEqual(len(result["controls"]), 60)
            for row in result["byTeam"]:
                self.assertAlmostEqual(row["perInning"], 4/15)
            self.assertEqual(result["thresholds"], dict(catalogue=True, hunter=True))
            self.assertAlmostEqual(result["pooled"][3]["mean"], 2/3)
            for v in result["pooled"][2:]:
                lo, hi = v["ci9875"]
                self.assertLess(lo, v["mean"])
                self.assertGreater(hi, v["mean"])
                self.assertLessEqual(lo, v["ci95"][0])
                self.assertGreaterEqual(hi, v["ci95"][1])
