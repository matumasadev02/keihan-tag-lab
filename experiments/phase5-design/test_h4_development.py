import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from audit_b_development_evidence import SCHEMA, PROTOCOL, expected_groups
from audit_h4_development import report, recorded_choices, count


class Coverage(unittest.TestCase):
    def test_gaps(self):
        boards = [{}, {"runnerAvoidanceActions": [
            {"actionId": "a", "allowedIds": ["b"]}, {"actionId": "b"}]}]
        self.assertEqual(count(recorded_choices(boards), "none"),
                         dict(target=3, verified=1, violations=1, unverified=2, notApplicable=None))
        self.assertEqual(count([], "empty")["notApplicable"], "empty")

    def test_pipeline(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            origin = dict(protocolHash=PROTOCOL, node="v22.14.0", platform="linux", arch="x64")
            marker = dict(schema=SCHEMA, origin=origin)
            (root/"DEVELOPMENT-EVIDENCE.marker").write_text(json.dumps(marker))
            groups = expected_groups()
            index = dict(**marker, authorization=False, finalLocked=True, protocolHash=PROTOCOL,
                         expectedGroups=64, entries=[], missing=[g["id"] for g in groups])
            for g in (groups[0], groups[8]):
                cases = []
                for c in g["conditions"]:
                    prediction = (dict(decisions=0, required=0, budgetExhausted=0,
                                       rate=None, reasons={}) if c["hunterMode"] == "belief" else None)
                    summary = dict(kind="abort", normal=False, reason="test", metrics=None,
                                   prediction=prediction, allowedRunnerChoices=0)
                    match = dict(scenario=dict(seed=g["seed"], teamCount=g["teamCount"],
                                               encounter="verified", researchControls=g["controls"]),
                                 manifest=dict(stationCount=59, clock=dict(T=1800),
                                               researchLoop=c, sourceHashes={}),
                                 result=dict(kind="abort", reason="test", timeline=[],
                                             innings=[], boardInnings=[]))
                    cases.append(dict(condition=c, match=match, summary=summary))
                raw = json.dumps(dict(**marker, group=g, authorization=False, finalLocked=True,
                                      synthetic=False, cases=cases)).encode()
                path = root/(g["id"]+".json")
                path.write_bytes(raw)
                index["entries"].append(dict(id=g["id"], bytes=len(raw),
                                             sha256=hashlib.sha256(raw).hexdigest(),
                                             summaries=[c["summary"] for c in cases]))
                index["missing"].remove(g["id"])
            out = report(root, index)
            self.assertEqual(len(out["cases"]), 8)
            self.assertEqual(out["decision"], "hold")
            self.assertIsNone(out["prediction"]["withinLimit"])
            self.assertEqual(out["cases"][0]["permittedObservation"]["unverified"], 1)
            path.write_bytes(raw+b" ")
            with self.assertRaisesRegex(ValueError, "raw file hash"):
                report(root, index)
