import unittest
from copy import deepcopy

from audit_development_scores import check_scores


def fixture(n):
    teams = "ABC"[:n]
    innings, rows = [], []
    for j, runner in enumerate(teams):
        s = dict(kind="normal", reason="cap" if j else "capture", L=1800 if j else 1799,
                 T=1800, captureTeams=[] if j else list(teams[1:]), score=None)
        if n == 2:
            s["score"] = dict(runner="1/1", hunter="0/1") if j else dict(runner="1799/1800", hunter="1/1800")
        i = dict(**s, runner=runner, inning=f"i{j+1}")
        if n == 3:
            i["allocation"] = dict.fromkeys(teams, "0") if j else dict(A="0", B="16", C="16")
        innings.append(i)
        rows.append(dict(match="board-p04", inning=i["inning"], payload=dict(revision="r1", result=deepcopy(s))))
    r = dict(kind="normal", timeline=[], innings=innings, ledger=dict(settlements=rows, corrections=[]))
    if n == 3:
        r.update(scoreUnitDenominator=3600, runnerTotals=dict(A="28784", B="28800", C="28800"),
                 hunterTotals=dict(A="0", B="16", C="16"))
    return dict(manifest=dict(K=8, Q=16), result=r)


class Scores(unittest.TestCase):
    def test_pair(self):
        m = fixture(2)
        self.assertEqual(check_scores(m, 2), 2)
        r = m["result"]
        for s in (r["innings"][0], r["ledger"]["settlements"][0]["payload"]["result"]):
            s["score"]["runner"] = "1/1"
        with self.assertRaisesRegex(ValueError, "fractions"):
            check_scores(m, 2)

    def test_equal_split_and_conserved_forgery(self):
        m = fixture(3)
        self.assertEqual(check_scores(m, 3), 3)
        r = m["result"]
        for a in (r["innings"][0]["allocation"], r["hunterTotals"]):
            a.update(B="32", C="0")
        with self.assertRaisesRegex(ValueError, "allocation"):
            check_scores(m, 3)
        r["innings"][0]["captureTeams"] = ["B"]
        with self.assertRaisesRegex(ValueError, "ledger"):
            check_scores(m, 3)
        r["ledger"]["settlements"][0]["payload"]["result"]["captureTeams"] = ["B"]
        self.assertEqual(check_scores(m, 3), 3)
        r["runnerTotals"]["A"] = "28785"
        with self.assertRaisesRegex(ValueError, "totals"):
            check_scores(m, 3)

    def test_missing_or_exception(self):
        m = fixture(3)
        m["result"]["ledger"]["settlements"].pop()
        with self.assertRaises(ValueError):
            check_scores(m, 3)
        m["result"]["timeline"].append(dict(kind="settlement", status="exception"))
        self.assertIsNone(check_scores(m, 3))
