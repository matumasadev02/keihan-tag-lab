"""Join one development group to its receipt and freshly replayed private audit.

Run from a clean Linux x64 checkout with Node 22.14.0. Redirect stdout
outside the evidence directory. A partial inventory never grants acceptance.
"""
import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

from audit_b_development_evidence import expected_groups, need
from audit_development_scores import check_scores
from audit_h4_development import count, inspect_case
from development_receipt import inspect

ROOT = Path(__file__).resolve().parents[2]
LOCK = dict(finalLocked=True, authorization=False, decision="hold")


def locked(row):
    need(row.get("authorization") is False and row.get("finalLocked") is True
         and row.get("decision") == "hold", "invalid authorization")


def combine(group, raw, receipt, replay, revision):
    key = group["id"]
    digest = hashlib.sha256(raw).hexdigest()
    record = json.loads(raw)
    locked(receipt)
    locked(replay)
    need(receipt["rawHashes"].get(key) == digest == replay["digest"], "digest")
    need(record["group"] == group and replay["id"] == key, "group")
    need(record["origin"] == receipt["origin"] == replay["source"], "source")
    need(replay["auditOrigin"] == dict(receipt["origin"], commit=revision), "audit origin")
    rows = []
    for condition, case, proof in zip(group["conditions"], record["cases"], replay["cases"], strict=True):
        locked(proof)
        need(proof["id"] == key and proof["condition"] == case["condition"] == condition, "condition")
        n = group["teamCount"]
        match = case["match"]
        scores = check_scores(match, n)
        need(scores == n == proof["innings"], "normal innings required")
        actions = sum(e["kind"] == "action" for b in match["result"]["boardInnings"] for e in b["events"])
        need(actions == proof["checked"] == proof["decisions"], "decision count")
        fallback = proof["fallback"]
        need(0 <= fallback <= actions, "fallback")
        missions = [m for i in match["result"]["innings"] for m in i["main"]]
        achieved = sum(m["result"]["status"] == "achieved" for m in missions)
        notified = sum(len(b["mainNotices"]) for b in match["result"]["boardInnings"])
        expected = dict(issued=len(missions), achieved=achieved, notified=notified,
                        unverifiedOutcomes=len(missions)-achieved)
        need(all(type(proof[k]) is int and proof[k] == v for k, v in expected.items()), "mission counts")
        gaps = {"secret-state counterfactuals", "settlement after receipt", "notice content provenance"}
        if fallback:
            gaps.add("runner fallback policy")
        need(isinstance(proof["unverified"], list) and gaps.issubset(proof["unverified"]), "lost gaps")
        boards = match["result"]["boardInnings"]
        prediction = case["summary"]["prediction"] or {}
        checks = dict(movements=actions, policyInputs=actions,
                      runnerInputs=sum(len(b.get("runnerAvoidanceActions", [])) for b in boards),
                      beliefInputs=prediction.get("decisions", 0), forecasts=prediction.get("required", 0),
                      regionFrames=sum(len(b.get("regionNotices", [])) + len(b.get("hunterNotices", []))
                                       for b in boards),
                      stops=n, captures=sum(i["reason"] == "capture" for i in match["result"]["innings"]),
                      visits=achieved, noProposal=sum(b.get("researchProposalTrace") is not None
                                                     and not b["researchProposalTrace"]["proposal"] for b in boards))
        need(proof.get("boundaryChecks") == checks and
             all(type(v) is int for v in proof["boundaryChecks"].values()), "boundary counts")
        # Membership and replay do not establish observation provenance.
        rows.append(dict(condition=condition, original=inspect_case(case),
                         prediction=case["summary"]["prediction"],
                         scoreInnings=count([True]*scores, None),
                         replayedMovements=count([True]*actions, "no decisions"),
                         fallbackDecisions=fallback,
                         missions=expected, boundaryChecks=checks,
                         remaining=proof["unverified"]))
    return dict(schema="phase5-development-group-audit-v1", id=key, sha256=digest,
                origin=receipt["origin"], auditOrigin=replay["auditOrigin"],
                inventoryComplete=receipt["inventoryComplete"], receiptReasons=receipt["reasons"],
                cases=rows, **LOCK)


def audit_group(directory, key, source, revision):
    group = next((g for g in expected_groups() if g["id"] == key), None)
    need(group is not None and re.fullmatch("[0-9a-f]{40}", revision), "development only")
    need(subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
         == revision, "wrong checkout")
    receipt = inspect(directory, source)
    return replay_group(directory, group, receipt, revision)


def replay_group(directory, group, receipt, revision):
    key = group["id"]
    source = receipt["origin"]["commit"]
    digest = receipt["rawHashes"][key]
    script = Path(__file__).resolve().with_name("h4-evidence-replay.mjs")
    output = subprocess.check_output(["node", script, directory.resolve(), key, source, digest],
                                     cwd=ROOT, stderr=subprocess.PIPE)
    raw = (directory/(key+".json")).read_bytes()
    return combine(group, raw, receipt, json.loads(output), revision)


def summarize_coverage(reports, receipt):
    """Count each check in its own units. Replay cannot close original gaps."""
    coverage = dict(original={}, replayedMovements={}, scoreInnings={})
    for report in reports:
        for case in report["cases"]:
            for name, check in case["original"].items():
                if name != "condition":
                    add_check(coverage["original"].setdefault(name, {}), check)
            for name in ("replayedMovements", "scoreInnings"):
                add_check(coverage[name], case[name])
    for field in ("unverified", "violations"):
        counts = {name: row[field] for name, row in coverage["original"].items()}
        need(counts == receipt[field], "receipt coverage mismatch")
    return coverage


def add_check(total, check):
    for field in ("target", "verified", "violations", "unverified"):
        total[field] = total.get(field, 0) + check[field]
    reasons = total.setdefault("notApplicableMatches", {})
    reason = check["notApplicable"]
    if reason is not None:
        reasons[reason] = reasons.get(reason, 0) + 1


def audit_inventory(directory, source, revision):
    """Recompute all four conditions per group; never import cached reports."""
    need(re.fullmatch("[0-9a-f]{40}", revision), "audit revision")
    need(subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
         == revision, "wrong checkout")
    receipt = inspect(directory, source)
    locked(receipt)
    groups = expected_groups()
    need(receipt["inventoryComplete"] is True and
         set(receipt["rawHashes"]) == {g["id"] for g in groups}, "incomplete inventory")
    reports = []
    totals = dict(matches=0, innings=0, movements=0, fallback=0, issued=0,
                  achieved=0, notified=0, unverifiedOutcomes=0)
    for group in groups:
        report = replay_group(directory, group, receipt, revision)
        reports.append(report)
        for case in report["cases"]:
            totals["matches"] += 1
            totals["innings"] += case["scoreInnings"]["verified"]
            totals["movements"] += case["replayedMovements"]["verified"]
            totals["fallback"] += case["fallbackDecisions"]
            for name, value in case["missions"].items():
                totals[name] += value
    need(totals["matches"] == receipt["matches"] == 256 and totals["innings"] == 640,
         "incomplete normal replay")
    coverage = summarize_coverage(reports, receipt)
    boundary_checks = {name: sum(c["boundaryChecks"][name] for g in reports for c in g["cases"])
                       for name in reports[0]["cases"][0]["boundaryChecks"]}
    # Detect changes even to early groups after their replay has finished.
    need(inspect(directory, source) == receipt, "receipt changed")
    return dict(schema="phase5-development-inventory-audit-v1", receipt=receipt,
                auditOrigin=reports[0]["auditOrigin"], groups=reports, totals=totals,
                coverage=coverage, boundaryChecks=boundary_checks, **LOCK)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    scope = parser.add_mutually_exclusive_group(required=True)
    scope.add_argument("group", nargs="?")
    scope.add_argument("--all-development", action="store_true",
                       help="replay all 64 groups sequentially; write stdout outside the evidence directory")
    parser.add_argument("--origin-commit", required=True)
    parser.add_argument("--audit-commit", required=True)
    args = parser.parse_args()
    try:
        if args.all_development:
            report = audit_inventory(args.directory, args.origin_commit, args.audit_commit)
        else:
            report = audit_group(args.directory, args.group, args.origin_commit, args.audit_commit)
        print(json.dumps(report, allow_nan=False))
    except Exception:
        print("Development group audit failed. No report issued.", file=sys.stderr)
        sys.exit(1)
