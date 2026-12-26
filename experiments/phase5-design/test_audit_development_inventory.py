"""Exercise the inventory join with synthetic receipt and replay boundaries."""
import hashlib
import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

import audit_development_group as audit
from test_development_scores import fixture


class Inventory(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.source, self.revision = "a"*40, "b"*40
        self.origin = dict(commit=self.source, node="v22.14.0", arch="x64", platform="linux")
        self.groups = {g["id"]: g for g in audit.expected_groups()}
        self.keys = list(self.groups)
        self.calls = []
        hashes = {}
        for key, group in self.groups.items():
            n = group["teamCount"]
            match = fixture(n)
            result = match["result"]
            result["boardInnings"] = [dict(mainNotices=[], events=[dict(kind="action")]) for _ in range(n)]
            for row in result["innings"]:
                row.update(main=[], terminal=row["L"])
            cases = [dict(condition=c, match=match, summary=dict(prediction=None)) for c in group["conditions"]]
            raw = json.dumps(dict(group=group, origin=self.origin, cases=cases)).encode()
            hashes[key] = hashlib.sha256(raw).hexdigest()
            (self.root/(key+".json")).write_bytes(raw)
        gaps = dict(recordedRunnerMembership=640, issuedProposal=0, normalScore=0,
                    independentLegality=256, permittedObservation=256,
                    safetyAndPendingCapture=256, noticeAndEvidence=256)
        self.receipt = dict(origin=self.origin, rawHashes=hashes, inventoryComplete=True,
                            unverified=gaps, violations=dict.fromkeys(gaps, 0),
                            reasons=["unverified-H4"], matches=256, **audit.LOCK)

    def child(self, argv, **kwargs):
        if argv[0] == "git":
            return self.revision
        _, _, directory, key, source, digest = argv
        self.assertEqual((directory, source), (self.root.resolve(), self.source))
        self.calls.append(key)
        group = self.groups[key]
        n = group["teamCount"]
        cases = [dict(id=key, condition=c, innings=n, decisions=n, checked=n, fallback=0,
                      issued=0, achieved=0, notified=0, unverifiedOutcomes=0,
                      boundaryChecks=dict(movements=n, policyInputs=n, runnerInputs=0, beliefInputs=0,
                                          forecasts=0, regionFrames=0, stops=n, captures=1, visits=0, noProposal=0),
                      unverified=["secret-state counterfactuals", "settlement after receipt",
                                  "notice content provenance"], **audit.LOCK) for c in group["conditions"]]
        for c, raw in zip(cases, json.loads((directory/(key+".json")).read_bytes()).get("cases", [])):
            c["boundaryChecks"]["runnerInputs"] = sum(len(b.get("runnerAvoidanceActions", []))
                                                       for b in raw["match"]["result"]["boardInnings"])
        return json.dumps(dict(id=key, cases=cases, digest=digest, source=self.origin,
                               auditOrigin=dict(self.origin, commit=self.revision), **audit.LOCK))

    def run_join(self, last=None):
        with patch.object(audit, "inspect", side_effect=[self.receipt, last or self.receipt]), \
             patch.object(audit.subprocess, "check_output", side_effect=self.child):
            return audit.audit_inventory(self.root, self.source, self.revision)

    def test_complete_still_held(self):
        report = self.run_join()
        self.assertEqual(self.calls, self.keys)
        self.assertEqual(len(report["groups"]), 64)
        self.assertEqual(report["totals"]["matches"], 256)
        self.assertEqual(report["boundaryChecks"]["policyInputs"], 640)
        self.assertEqual(report["totals"]["movements"], 640)
        self.assertEqual(report["totals"]["innings"], 640)
        self.assertEqual(report["receipt"]["reasons"], ["unverified-H4"])
        self.assertEqual(report["decision"], "hold")
        self.assertFalse(report["authorization"])
        self.assertTrue(report["finalLocked"])

    def test_coverage_keeps_original_gaps_and_reasons(self):
        coverage = self.run_join()["coverage"]
        original = coverage["original"]
        self.assertEqual(original["recordedRunnerMembership"],
                         dict(target=640, verified=0, violations=0, unverified=640,
                              notApplicableMatches={}))
        self.assertEqual(original["permittedObservation"]["unverified"], 256)
        self.assertEqual(original["issuedProposal"]["notApplicableMatches"],
                         {"no issued main mission": 256})
        self.assertEqual(original["issuedProposal"]["target"], 0)
        self.assertEqual(original["normalScore"]["verified"], 256)
        self.assertEqual(coverage["scoreInnings"]["verified"], 640)
        self.assertEqual(coverage["replayedMovements"]["verified"], 640)

    def test_violation_is_verified_and_empty_choice_list_is_excluded(self):
        key = self.keys[0]
        path = self.root/(key+".json")
        record = json.loads(path.read_bytes())
        boards = record["cases"][0]["match"]["result"]["boardInnings"]
        boards[0]["runnerAvoidanceActions"] = [dict(allowedIds=["a"], actionId="b")]
        boards[1]["runnerAvoidanceActions"] = []
        path.write_text(json.dumps(record))
        self.receipt["rawHashes"][key] = hashlib.sha256(path.read_bytes()).hexdigest()
        self.receipt["unverified"]["recordedRunnerMembership"] -= 2
        self.receipt["violations"]["recordedRunnerMembership"] = 1
        self.receipt["reasons"].append("violations")
        report = self.run_join()
        self.assertEqual(report["coverage"]["original"]["recordedRunnerMembership"],
                         dict(target=639, verified=1, violations=1, unverified=638,
                              notApplicableMatches={}))
        self.assertEqual(report["decision"], "hold")

    def test_receipt_disagreement(self):
        for field in ("violations", "unverified"):
            with self.subTest(field=field), patch.dict(self.receipt[field], permittedObservation=1):
                with self.assertRaisesRegex(ValueError, "receipt coverage mismatch"):
                    self.run_join()

    def test_missing_before_replay(self):
        del self.receipt["rawHashes"][self.keys[-1]]
        with self.assertRaisesRegex(ValueError, "incomplete inventory"):
            self.run_join()
        self.assertEqual(self.calls, [])

    def test_changed_early_group_after_replay(self):
        changed = deepcopy(self.receipt)
        changed["rawHashes"][self.keys[0]] = "0"*64
        with self.assertRaisesRegex(ValueError, "receipt changed"):
            self.run_join(changed)

    def test_corrupt_last_file(self):
        (self.root/(self.keys[-1]+".json")).write_bytes(b"{}")
        with self.assertRaisesRegex(ValueError, "digest"):
            self.run_join()
