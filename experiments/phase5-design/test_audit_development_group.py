import hashlib
import json
import unittest
from copy import deepcopy
from pathlib import Path

from audit_development_group import LOCK, audit_group, combine, expected_groups
from test_development_scores import fixture


class GroupAudit(unittest.TestCase):
    # Only the join is synthetic. Receipt and replay have separate checks.
    def setUp(self):
        g = self.group = expected_groups()[0]
        self.revision = "b"*40
        origin = dict(commit="a"*40, node="v22.14.0", platform="linux", arch="x64")
        match = fixture(2)
        result = match["result"]
        result["boardInnings"] = [dict(mainNotices=[], events=[dict(kind="action")]) for _ in range(2)]
        for i in result["innings"]:
            i.update(main=[], terminal=i["L"])
        cases = [dict(condition=c, match=match, summary=dict(prediction=None)) for c in g["conditions"]]
        self.raw = json.dumps(dict(group=g, origin=origin, cases=cases)).encode()
        digest = hashlib.sha256(self.raw).hexdigest()
        self.receipt = dict(origin=origin, rawHashes={g["id"]: digest}, inventoryComplete=False,
                            reasons=["missing-groups", "unverified-H4"], **LOCK)
        proofs = [dict(id=g["id"], condition=deepcopy(c), innings=2, checked=2, decisions=2,
                       fallback=0, issued=0, achieved=0, notified=0, unverifiedOutcomes=0,
                      boundaryChecks=dict(movements=2, policyInputs=2, runnerInputs=0, beliefInputs=0,
                                          forecasts=0, regionFrames=0, stops=2, captures=1, visits=0, noProposal=0),
                       unverified=["secret-state counterfactuals", "settlement after receipt",
                                   "notice content provenance"], **LOCK) for c in g["conditions"]]
        self.replay = dict(id=g["id"], source=deepcopy(origin), digest=digest, cases=proofs,
                           auditOrigin=dict(origin, commit=self.revision), **LOCK)

    def join(self):
        return combine(self.group, self.raw, self.receipt, self.replay, self.revision)

    def test_coverage_is_separate(self):
        report = self.join()
        self.assertEqual(report["decision"], "hold")
        self.assertFalse(report["inventoryComplete"])
        self.assertEqual(len(report["cases"]), 4)
        for case in report["cases"]:
            self.assertEqual(case["original"]["permittedObservation"]["unverified"], 1)
            self.assertEqual(case["replayedMovements"]["verified"], 2)
            self.assertEqual(case["scoreInnings"]["verified"], 2)
            self.assertIn("secret-state counterfactuals", case["remaining"])

    def test_wrong_scope_and_evidence(self):
        original = self.replay
        for mutate in [
            lambda r: r["cases"][0].pop("boundaryChecks"),
            lambda r: r["cases"][0]["boundaryChecks"].update(captures=True),
            lambda r: r["cases"][0]["boundaryChecks"].update(policyInputs=0),
            lambda r: r.update(id="different"),
            lambda r: r["source"].update(commit="0"*40),
            lambda r: r["auditOrigin"].update(commit="0"*40),
            lambda r: r["cases"].pop(),
            lambda r: r["cases"].append(r["cases"][0]),
            lambda r: r["cases"].reverse(),
            lambda r: r["cases"][1].update(condition=r["cases"][0]["condition"]),
            lambda r: r["cases"][0].update(checked=1),
            lambda r: r["cases"][0].update(issued=1, unverifiedOutcomes=1),
            lambda r: r["cases"][0].update(achieved=1),
            lambda r: r["cases"][0].update(notified=1),
            lambda r: r["cases"][0].update(unverifiedOutcomes=1),
            lambda r: r["cases"][0].update(unverified=[]),
            lambda r: r["cases"][0].update(fallback=1),
            lambda r: r["cases"][0].update(authorization=True),
        ]:
            self.replay = deepcopy(original)
            mutate(self.replay)
            with self.assertRaises(ValueError):
                self.join()
        self.replay = original
        self.raw += b" "
        with self.assertRaisesRegex(ValueError, "digest"):
            self.join()

    def test_reserved_rejected_before_read(self):
        with self.assertRaisesRegex(ValueError, "development only"):
            audit_group(Path("absent"), "reserved-reference-2-200000", "a"*40, self.revision)
