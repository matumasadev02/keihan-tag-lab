"""Synthetic contract tests; no game runs or final seeds."""
import copy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("analysis", Path(__file__).with_name(
    "closed-loop-independent-analysis.py"))
a = importlib.util.module_from_spec(spec)
spec.loader.exec_module(a)


def fixture():
    groups = a.plan()
    origin = dict(commit=a.COMMIT, protocolHash=a.protocol_hash(groups),
                  node="v22.14.0", platform="linux", arch="x64")
    records, comparisons = [], []
    for g in groups:
        n = g["teamCount"]
        teams = "ABC"[:n]
        rows = []
        for c in g["conditions"]:
            innings = []
            for j, runner in enumerate(teams):
                innings.append(dict(runner=runner, L=1800, reason="limit",
                                    issued=0, achieved=0, proposal=None,
                                    allocation={t: "0" for t in teams},
                                    hunterStations={teams[(j+k)%n]: str(k) for k in range(1,n)}))
            rows.append(dict(normal=True, kind="normal", condition=c, innings=innings,
                             elapsedMs=1, scoreUnitDenominator=32,
                             runnerTotals={t: "0" for t in teams},
                             hunterTotals={t: "0" for t in teams}))
        records.append(dict(schema="phase5-closed-loop-fairness-group-v1", origin=origin,
                            group=g, rows=rows))
        m = dict(survival=1, captures=0, issued=0, achieved=0, elapsedMs=1)
        if n == 3:
            m.update({p+t: 0 for p in ("hunter", "runner") for t in teams})
        for j in range(1, len(rows)):
            k = 0 if g["kind"] == "mission" or j < 3 else 1
            comparisons.append(dict(group=g["id"], kind=g["kind"], profile=g["profile"],
                                    seed=g["seed"], teamCount=n, issue=g["issue"], window=g["window"],
                                    control=g["conditions"][k], treatment=g["conditions"][j],
                                    normal=True, controlMetrics=m.copy(), treatmentMetrics=m.copy(),
                                    delta={key: 0 for key in m}))
    summary = dict(expectedGroups=144, receivedGroups=144, expectedMatches=368,
                   receivedMatches=368, comparisons=comparisons,
                   adoption="development-only-final-locked")
    return dict(schema="phase5-closed-loop-fairness-collection-v1", origin=origin,
                missing=[], records=records, summary=summary), copy.deepcopy(summary)


class Tests(unittest.TestCase):
    def test_complete(self):
        c, s = fixture()
        result = a.analyze(c, s)
        self.assertEqual(len(result["strata"]), 28)
        self.assertTrue(all(x["inferenceAllowed"] for x in result["strata"]))
        self.assertTrue(all(x["metrics"]["survival"]["exploratory95"] == [0, 0]
                            for x in result["strata"]))
        self.assertTrue(result["finalLocked"])

    def test_wrong_origin(self):
        c, s = fixture()
        c["origin"]["commit"] = "0"*40
        with self.assertRaisesRegex(ValueError, "provenance"):
            a.analyze(c, s)

    def test_corrupt_summary(self):
        c, s = fixture()
        s["comparisons"][0]["delta"]["issued"] = 1
        c["summary"] = s
        with self.assertRaisesRegex(ValueError, "summary mismatch"):
            a.analyze(c, s)

    def test_missing(self):
        c, s = fixture()
        c["missing"] = [c["records"][0]["group"]["id"]]
        with self.assertRaisesRegex(ValueError, "incomplete"):
            a.analyze(c, s)

    def test_station_balance(self):
        c, s = fixture()
        group = next(r for r in c["records"] if r["group"]["kind"] == "fairness")
        group["rows"][1]["innings"][0]["hunterStations"]["B"] = "wrong"
        with self.assertRaisesRegex(ValueError, "station balance"):
            a.analyze(c, s)

    def test_incomplete_normal_pairs(self):
        c, s = fixture()
        c["records"][0]["rows"][1]["normal"] = False
        for summary in (c["summary"], s):
            p = summary["comparisons"][0]
            p.update(normal=False, treatmentMetrics=None, delta=None)
        result = a.analyze(c, s)
        first = result["strata"][0]
        self.assertEqual(first["normalPairs"], 7)
        self.assertFalse(first["inferenceAllowed"])
        self.assertIsNone(first["metrics"]["survival"]["exploratory95"])


if __name__ == "__main__":
    unittest.main()
