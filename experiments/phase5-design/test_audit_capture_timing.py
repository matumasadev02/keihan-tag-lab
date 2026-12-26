import tempfile
import unittest
from pathlib import Path

from audit_capture_timing import audit, classify


class Timing(unittest.TestCase):
    def setUp(self):
        self.board = dict(start=100, events=[dict(kind="capture-receipt", at=111)],
                          researchActions=[], regionNotices=[], hunterNotices=[], mainNotices=[])
        self.inning = dict(terminal=110, reason="capture", L=10, runner="A", main=[])

    def test_same_tick_and_stop(self):
        self.board["events"][:0] = [
            dict(kind="action", team="B", at=t, position=dict(mode="walking")) for t in (109, 110, 111)]
        self.board["researchActions"] = [dict(at=110, predictionAudit=dict(required=True))]
        self.board["regionNotices"] = [dict(slot=110)]
        self.board["hunterNotices"] = [dict(frame=dict(slot=111))]
        self.board["mainNotices"] = [dict(tick=110)]
        self.inning["main"] = [dict(start=110, result=dict(status="achieved", t=110))]
        counts = classify(self.board, self.inning, 111)
        self.assertEqual(counts["actions"], 3)
        for key in ("sameActionInnings", "sameMove", "sameHunter", "sameForecast", "sameRunnerFrame",
                    "actionsAfterTerminal", "framesAfterTerminal", "actionsFromStop", "framesFromStop",
                    "mainNoticesFromTerminal", "issuesFromTerminal", "achievementsFromTerminal"):
            self.assertEqual(counts[key], 1, key)
        self.assertEqual(counts["sameHunterFrame"], 0)

    def test_cap_is_not_capture(self):
        self.inning["reason"] = "cap"
        self.board["events"] = [dict(kind="action", at=110, team="A", position=dict(mode="waiting")),
                                dict(kind="cap", at=110)]
        counts = classify(self.board, self.inning, 110)
        self.assertEqual(counts["sameWait"], 0)
        self.assertEqual(counts["actionsFromStop"], 1)

    def test_clock_mismatch(self):
        with self.assertRaisesRegex(ValueError, "delay"):
            classify(self.board, self.inning, 110)
        self.board["events"][-1]["at"] = 112
        with self.assertRaisesRegex(ValueError, "stop disagreement"):
            classify(self.board, self.inning, 111)

    def test_unrelated_receipt(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "other.json"
            path.write_text("{}")
            with self.assertRaisesRegex(ValueError, "wrong receipt"):
                audit(Path(d), path)
