import unittest
from collections import Counter

from audit_h5_joint import coverage
from final_b_audit_join import assess


class CoverageTests(unittest.TestCase):
    def setUp(self):
        self.summary = dict(normal=True, captures=1, recordedAllowedChoices=2,
                            prediction=dict(required=1, budgetExhausted=0))
        self.checks = dict(stops=2, movements=5, policyInputs=5, captures=1, runnerInputs=2, forecasts=1)
        self.counts = Counter(innings=2, decisions=5, forecasts=1)
        self.times = Counter(innings=2, captures=1, actions=5, sameForecast=1, sameWait=1)

    def gate(self, **extra):
        row = coverage(dict(hunterMode="belief"), self.summary, self.checks,
                       self.counts, self.times + Counter(extra))
        return assess([row], missing=False, intervals=True)

    def test_pending_frame(self):
        self.assertEqual(self.gate()["reasons"], [])
        for name in ("sameRunnerFrame", "sameHunterFrame"):
            gate = self.gate(**{name: 2})
            self.assertEqual(gate["reasons"], ["unverified"])
            self.assertEqual(gate["unverified"]["permittedObservation"], 1)
            self.assertEqual(gate["prediction"]["required"], 1)

    def test_late_signal(self):
        gate = self.gate(actionsFromStop=1, mainNoticesFromTerminal=1)
        self.assertEqual(gate["reasons"], ["violations"])
        self.assertEqual(gate["violations"]["safetyAndPendingCapture"], 1)
        self.assertEqual(gate["violations"]["noticeAndEvidence"], 1)

    def test_counts(self):
        for name in self.checks:
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.checks[name] += 1
                try:
                    self.gate()
                finally:
                    self.checks[name] -= 1
