import copy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("plan", Path(__file__).with_name("poi-frontier-candidate-plan.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def fixture():
    frontier = [dict(qid=f"Q{i}", status="not-requested", rootCount=2,
                     minP279Depth=0, missionEligible=False) for i in range(100, 160)]
    ranked = [dict(r, poiRootCount=1, poiMinP279Depth=0) for r in frontier]
    return ranked, frontier


class PlanTest(unittest.TestCase):
    def test_exact_prefix(self):
        ranked, frontier = fixture()
        self.assertEqual(m.select(ranked, frontier, {"Q1"}, 50), ranked[:50])

    def test_fail_closed(self):
        ranked, frontier = fixture()
        for bad in (0, 201, True, 50.0):
            with self.assertRaises(ValueError):
                m.select(ranked, frontier, set(), bad)
        with self.assertRaises(ValueError):
            m.select(ranked, frontier, {"Q101"}, 50)
        for wrong in (ranked[::-1], ranked[:-1], ranked[:-1]+[ranked[0]]):
            with self.assertRaises(ValueError):
                m.select(wrong, frontier, set(), 50)
        for key, value in (("missionEligible", True), ("poiRootCount", 3),
                           ("poiMinP279Depth", -1), ("status", "missing"), ("rootCount", 2.0)):
            wrong = copy.deepcopy(ranked)
            wrong[0][key] = value
            with self.assertRaises(ValueError):
                m.select(wrong, frontier, set(), 50)
        with self.assertRaises(ValueError):
            m.select(ranked, frontier, set(), 100)
        with self.assertRaises(ValueError):
            m.requested_ids([dict(qid="Q1", missionEligible=False)], [dict(qid="Q1", missionEligible=False)])


if __name__ == "__main__":
    unittest.main()
