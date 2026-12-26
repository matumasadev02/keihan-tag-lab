import json
import tempfile
import unittest
from pathlib import Path

from audit_b_development_evidence import PROTOCOL
from final_b_synthetic_analysis import analyze
from final_b_audit_join import AuditFixtures, assess, development, digest, encode


class Join(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.origin = dict(protocolHash=PROTOCOL, commit="fixture", node="fixture",
                           platform="fixture", arch="fixture")

    def test_gates(self):
        for scenario, reasons in (("normal", []), ("at-limit", []), ("gap", ["unverified"]),
                                  ("violation", ["violations"]), ("no-forecast", ["prediction-unevaluated"]),
                                  ("over-limit", ["prediction-limit"])):
            store = AuditFixtures(self.root/scenario, self.origin, scenario)
            cases = json.loads(store.fixture(next(iter(store.groups))))["body"]["cases"]
            result = assess(cases, missing=False, intervals=True)
            self.assertEqual(result["reasons"], reasons)
            if scenario == "no-forecast":
                self.assertIsNone(result["prediction"]["rate"])
            cases[0]["scoreInnings"]["verified"] = True
            with self.assertRaises(ValueError):
                assess(cases, missing=False, intervals=True)

    def test_reject_rehashed_changes(self):
        store = AuditFixtures(self.root, self.origin, "normal")
        key = next(iter(store.groups))
        store.save(key)
        path = self.root/(key+".json")
        for field, value in [("metrics", {}), ("permittedObservation", {}), ("condition", {})]:
            body = json.loads(store.fixture(key))["body"]
            body["cases"][0][field] = value
            if field == "condition":
                body["cases"][0][field] = body["cases"][1][field]
            path.write_bytes(encode(dict(body=body, sha256=digest(encode(body)))))
            with self.assertRaises(ValueError):
                store.inspect()
        with self.assertRaises(ValueError):
            AuditFixtures(self.root, dict(self.origin, commit="other"), "normal")
        with self.assertRaises(ValueError):
            development(self.root, path)

    def test_legacy_analysis_rejects_audited_stores(self):
        store = AuditFixtures(self.root, self.origin, "gap")
        store.save(next(iter(store.groups)))
        with self.assertRaisesRegex(ValueError, "pattern-only"):
            analyze(store)

    def test_resume(self):
        store = AuditFixtures(self.root, self.origin, "normal")
        keys = list(store.groups)
        for key in keys[:-1]:
            store.save(key)
        for expected in (False, True):
            reopened = AuditFixtures(self.root, self.origin, "normal")
            if expected:
                reopened.save(keys[-1])
            report = reopened.assess_saved()
            self.assertEqual(report["blocks"], 127+int(expected))
            self.assertEqual(report["thresholds"], dict(catalogue=True, hunter=True) if expected else None)
            self.assertEqual(report["decision"], "hold")
            self.assertTrue(report["finalLocked"])
            self.assertFalse(report["authorization"])
