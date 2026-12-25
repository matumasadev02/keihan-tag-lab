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
        # Membership and replay do not establish observation provenance.
        rows.append(dict(condition=condition, original=inspect_case(case),
                         prediction=case["summary"]["prediction"],
                         scoreInnings=count([True]*scores, None),
                         replayedMovements=count([True]*actions, "no decisions"),
                         fallbackDecisions=fallback,
                         missions=expected,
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
    digest = receipt["rawHashes"][key]
    script = Path(__file__).resolve().with_name("h4-evidence-replay.mjs")
    output = subprocess.check_output(["node", script, directory.resolve(), key, source, digest],
                                     cwd=ROOT, stderr=subprocess.PIPE)
    raw = (directory/(key+".json")).read_bytes()
    return combine(group, raw, receipt, json.loads(output), revision)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("group")
    parser.add_argument("--origin-commit", required=True)
    parser.add_argument("--audit-commit", required=True)
    args = parser.parse_args()
    try:
        report = audit_group(args.directory, args.group, args.origin_commit, args.audit_commit)
        print(json.dumps(report, allow_nan=False))
    except Exception:
        print("Development group audit failed. No report issued.", file=sys.stderr)
        sys.exit(1)
