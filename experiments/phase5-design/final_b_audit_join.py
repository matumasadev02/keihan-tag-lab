"""Offline B rehearsal. No engine entry point, authorization or real final inputs."""
import json
from collections import Counter
from pathlib import Path

from audit_b_development_evidence import expected_groups, need
from audit_development_group import LOCK, locked, summarize_coverage
from development_receipt import inspect
from final_b_synthetic_analysis import _synthetic_statistics
from final_b_synthetic_store import SyntheticStore, digest, encode

REQUIRED = ("independentLegality", "permittedObservation", "safetyAndPendingCapture",
            "noticeAndEvidence", "scoreInnings")
SCENARIOS = ("normal", "abnormal-two", "abnormal-three", "gap", "violation",
             "no-forecast", "at-limit", "over-limit")
DEV_AUDIT = "972613dda7fdd8cdae35b87c3f9ef3d0d2f0c6e38432692b1858559cfac273bd"


def natural(value):
    return type(value) is int and value >= 0


def assess(cases, *, missing, intervals):
    """Common audit checks. Counts belong to distinct obligations, not unique matches."""
    gaps, violations = Counter(), Counter()
    reasons = []
    required = exhausted = 0
    for case in cases:
        for name in REQUIRED:
            check = case[name]
            t, v, u, bad = (check[k] for k in ("target", "verified", "unverified", "violations"))
            need(all(map(natural, (t, v, u, bad))) and t == v+u and bad <= v, "audit counts")
            if t:
                need(check["notApplicable"] is None, "unexpected exclusion")
            else:
                need(name == "scoreInnings" and check["notApplicable"] == "abnormal match excluded"
                     and case["normal"] is False, "unsupported exclusion")
            gaps[name] += u
            violations[name] += bad
        pred = case["prediction"]
        if case["condition"]["hunterMode"] == "baseline":
            need(pred is None, "baseline forecast")
        else:
            n, k = pred["required"], pred["budgetExhausted"]
            need(natural(n) and natural(k) and k <= n, "forecast counts")
            required += n
            exhausted += k
    if missing:
        reasons.append("missing-groups")
    if not intervals:
        reasons.append("statistical-coverage")
    if any(gaps.values()):
        reasons.append("unverified")
    if any(violations.values()):
        reasons.append("violations")
    if not required:
        reasons.append("prediction-unevaluated")
    elif 20*exhausted > required:
        reasons.append("prediction-limit")
    return dict(reasons=reasons, unverified=dict(gaps), violations=dict(violations),
                prediction=dict(required=required, exhausted=exhausted,
                                rate=exhausted/required if required else None))


class AuditFixtures(SyntheticStore):
    """One deterministic, immutable set of synthetic metrics and checks per scenario."""
    def __init__(self, root, origin, scenario):
        need(scenario in SCENARIOS, "scenario")
        self.scenario = scenario
        abnormal = {"abnormal-two": ["reserved-reference-2-200000"],
                    "abnormal-three": ["reserved-reference-3-200000"]}
        super().__init__(root, dict(origin, auditFixture="join-v1", scenario=scenario),
                         abnormal.get(scenario, ()))
        self.index = {key: j for j, key in enumerate(self.groups)}

    def fixture(self, key):
        body = json.loads(super().fixture(key))["body"]
        index = self.index[key]
        n = body["group"]["teamCount"]
        for j, case in enumerate(body["cases"]):
            normal = case["normal"]
            if normal:
                caught = j % 2 and index % 2 == 0
                case["metrics"] = dict(issued=j//2, achieved=j//2, captures=int(caught),
                                       survival=29/30 if caught else 1,
                                       hunterPoints=16*n/30 if caught else 0)
            for name in REQUIRED:
                score = name == "scoreInnings"
                t = (n if normal else 0) if score else 1
                probe = index == j == 0 and name == "permittedObservation"
                gap = int(probe and self.scenario == "gap")
                case[name] = dict(target=t, verified=t-gap, unverified=gap,
                                  violations=int(probe and self.scenario == "violation"),
                                  notApplicable=None if t else "abnormal match excluded")
            # Each artificial Belief match has 20 required forecasts, except in the zero case.
            case["prediction"] = None if not j % 2 else dict(
                required=0 if self.scenario == "no-forecast" else 20,
                budgetExhausted={"at-limit": 1, "over-limit": 2}.get(self.scenario, 0))
        return encode(dict(body=body, sha256=digest(encode(body))))

    def assess_saved(self):
        receipt = self.inspect()
        stored, cases = [], []
        for key, group in self.groups.items():
            metrics = None
            if key in receipt["hashes"]:
                raw = (self.root/(key+".json")).read_bytes()
                need(digest(raw) == receipt["hashes"][key], "changed after inspection")
                body = json.loads(raw)["body"]
                need(body["group"] == group and
                     [c["condition"] for c in body["cases"]] == group["conditions"], "condition")
                cases.extend(body["cases"])
                metrics = [c["metrics"] for c in body["cases"]]
            stored.append(dict(group=group, metrics=metrics))
        stats = _synthetic_statistics(receipt, stored)
        need(stats["overall"]["received"] == len(receipt["hashes"]) and
             stats["finalLocked"] is True and stats["authorization"] is False and
             stats["synthetic"] is True, "analysis boundary")
        need(self.inspect() == receipt, "changed during analysis")
        audit = assess(cases, missing=receipt["missing"], intervals=stats["eligibleForSyntheticIntervals"])
        thresholds = None if audit["reasons"] else stats["thresholds"]
        return dict(schema="phase5-b-audited-fixtures-v1", synthetic=True, scenario=self.scenario,
                    origin=json.loads(self.marker)["origin"], receipt=receipt, audit=audit,
                    blocks=stats["completeSeedBlocks"], controls=len(stats["controls"]),
                    failedControls=sum(not s["eligible"] for s in stats["controls"]),
                    pooled=None if audit["reasons"] else stats["pooled"], thresholds=thresholds, **LOCK)


def development(directory, audit_path):
    # The frozen replay is not interchangeable with a new source, an old audit or a fixture.
    raw = Path(audit_path).read_bytes()
    need(digest(raw) == DEV_AUDIT, "development audit digest")
    audit = json.loads(raw)
    locked(audit)
    receipt = inspect(Path(directory), audit["receipt"]["origin"]["commit"])
    need(receipt == audit["receipt"] and receipt["inventoryComplete"], "receipt mismatch")
    cases = []
    remaining = Counter()
    for group, proof in zip(expected_groups(), audit["groups"], strict=True):
        locked(proof)
        need(group["id"] == proof["id"] and receipt["rawHashes"][proof["id"]] == proof["sha256"]
             and receipt["origin"] == proof["origin"] and audit["auditOrigin"] == proof["auditOrigin"],
             "audit binding")
        for cond, row in zip(group["conditions"], proof["cases"], strict=True):
            need(cond == row["condition"] == row["original"]["condition"], "audit condition")
            cases.append(dict(row["original"], prediction=row["prediction"],
                              scoreInnings=row["scoreInnings"], normal=True))
            remaining.update(row["remaining"])
    need(summarize_coverage(audit["groups"], receipt) == audit["coverage"], "coverage")
    result = assess(cases, missing=False, intervals=receipt["statistics"]["eligibleForExploratoryIntervals"])
    need(all(result["prediction"][k] == receipt["prediction"][k] for k in result["prediction"]),
         "forecast mismatch")
    result["reasons"].insert(0, "development-only")
    return dict(schema="phase5-b-audited-development-v1", synthetic=False, origin=receipt["origin"],
                auditOrigin=audit["auditOrigin"], auditHash=DEV_AUDIT, matches=len(cases),
                remaining=dict(remaining), audit=result, thresholds=None, **LOCK)


if __name__ == "__main__":
    import argparse
    import subprocess
    import sys
    from audit_b_development_evidence import PROTOCOL

    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(required=True, dest="mode")
    dev = modes.add_parser("development")
    dev.add_argument("records", type=Path)
    dev.add_argument("audit", type=Path)
    fixture = modes.add_parser("fixture")
    fixture.add_argument("scenario", choices=SCENARIOS)
    fixture.add_argument("directory", type=Path)
    fixture.add_argument("--partial", action="store_true")
    fixture.add_argument("--inspect-only", action="store_true")
    args = parser.parse_args()
    try:
        here = Path(__file__).resolve().parent

        def version(*cmd):
            return subprocess.check_output(cmd, cwd=here, text=True).strip()

        need(not version("git", "status", "--porcelain"), "clean worktree required")
        runtime = json.loads(version("node", "-p",
                                     "JSON.stringify({node:process.version,platform:process.platform,arch:process.arch})"))
        origin = dict(runtime, commit=version("git", "rev-parse", "HEAD"), protocolHash=PROTOCOL,
                      python=sys.version.split()[0])
        if args.mode == "development":
            output = development(args.records, args.audit)
        else:
            if args.inspect_only:
                need(not args.partial and (args.directory/"SYNTHETIC.marker").is_file(), "missing store")
            store = AuditFixtures(args.directory, origin, args.scenario)
            if not args.inspect_only:
                keys = list(store.groups)
                for group_id in (keys[:-1] if args.partial else keys):
                    store.save(group_id)
            output = store.assess_saved()
        print(json.dumps(dict(output, integration=origin), sort_keys=True, allow_nan=False))
    except Exception as exc:
        sys.exit("Locked comparison check failed (" + type(exc).__name__ + ")")
