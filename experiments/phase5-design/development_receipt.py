"""Read-only development receipt. A complete inventory cannot authorize a final run."""
import argparse
import json
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

from audit_b_development_evidence import audit, expected_groups, need
from audit_development_statistics import calculate, compare
from audit_h4_development import report

MARKER = "DEVELOPMENT-EVIDENCE.marker"


def inventory(root):
    need(root.is_dir() and not root.is_symlink(), "directory")
    keys = [g["id"] for g in expected_groups()]
    allowed = {MARKER} | {key+".json" for key in keys}
    files = list(root.iterdir())
    need(all(p.name in allowed and not p.is_symlink() and p.is_file() for p in files),
         "unexpected file, link or lock")
    need((root/MARKER).is_file(), "missing marker")
    return [key for key in keys if not (root/(key+".json")).is_file()]


def inspect(root, commit):
    need(re.fullmatch("[0-9a-f]{40}", commit), "expected source commit")
    missing = inventory(root)
    bridge = Path(__file__).with_name("development-statistics-bridge.mjs")
    data = json.loads(subprocess.check_output(["node", bridge, root], stderr=subprocess.PIPE))
    index = data["index"]
    need(index["origin"]["commit"] == commit, "unexpected origin")
    need(missing == index["missing"], "inventory changed")
    verified = audit(root, index)
    stats = calculate(verified["results"])
    compare(stats, data["stats"])
    h4 = report(root, index)
    need(h4["origin"] == verified["origin"] and h4["missing"] == missing, "H4 scope")
    hashes = {e["id"]: e["sha256"] for e in index["entries"]}
    need(len(h4["cases"]) == 4*len(hashes), "condition count")
    gaps = Counter()
    violations = Counter()
    for case in h4["cases"]:
        need(case["sha256"] == hashes[case["id"]], "H4 source mismatch")
        for key, value in case.items():
            if isinstance(value, dict) and "unverified" in value:
                gaps[key] += value["unverified"]
                violations[key] += value["violations"]
    need(inventory(root) == missing and
         json.loads((root/MARKER).read_bytes()) == dict(schema=index["schema"], origin=index["origin"]),
         "inventory or marker changed")
    reasons = ["development-only"]
    if missing:
        reasons.append("missing-groups")
    if not stats["eligibleForExploratoryIntervals"]:
        reasons.append("incomplete-seed-blocks")
    if any(gaps.values()):
        reasons.append("unverified-H4")
    if any(violations.values()):
        reasons.append("violations")
    if h4["prediction"]["withinLimit"] is not True:
        reasons.append("prediction-unevaluated" if not h4["prediction"]["required"] else "prediction-limit")
    return dict(schema="phase5-development-receipt-v1", origin=index["origin"],
                rawHashes=hashes, inventoryComplete=not missing, matches=len(h4["cases"]),
                statistics=stats, prediction=h4["prediction"], unverified=dict(gaps),
                violations=dict(violations), reasons=reasons, finalLocked=True,
                authorization=False, decision="hold")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--origin-commit", required=True)
    args = parser.parse_args()
    try:
        result = inspect(args.directory, args.origin_commit)
    except Exception as exc:
        # Do not print raw traces or child-process diagnostics in shared logs.
        print("Development verification failed (" + type(exc).__name__ + ")", file=sys.stderr)
        sys.exit(1)
    print(json.dumps(result, allow_nan=False))
    sys.exit(0 if result["inventoryComplete"] else 2)
