"""Independent development-only paired statistics. No authorization or engine runs."""
import argparse
import json
import math
import subprocess
from pathlib import Path
from statistics import fmean

from audit_b_development_evidence import audit, expected_groups, need

SPECS = (("issued", "catalogue"), ("achieved", "catalogue"),
         ("survival", "hunter"), ("hunterPoints", "hunter"))


def intervals(blocks):
    state = 80391
    columns = [[] for _ in SPECS]
    for _ in range(20000):
        sampled = []
        for _ in blocks:
            state = (1664525 * state + 1013904223) % (2**32)
            sampled.append(blocks[(state * len(blocks)) // (2**32)])
        for column, values in zip(columns, zip(*sampled)):
            column.append(fmean(values))

    def quantile(xs, p):
        pos = p * (len(xs) - 1)
        i = int(pos)
        return xs[i] + (xs[i+1] - xs[i]) * (pos-i)

    result = []
    for xs in columns:
        xs.sort()
        result.append([quantile(xs, p) for p in (.025, .975, .00625, .99375)])
    return result


def calculate(results):
    groups = expected_groups()
    by_id = {g["id"]: g for g in groups}
    seen = set()
    effects = {}
    captures = 0
    capture_seeds = set()
    for row in results:
        key = row["id"]
        need(key in by_id and key not in seen, "unexpected or duplicate development group")
        seen.add(key)
        cases = row["cases"]
        need(len(cases) == 4, "condition count")
        seed = by_id[key]["seed"]
        for case in cases:
            if case["normal"] and case["captures"]:
                captures += case["captures"]
                capture_seeds.add(seed)
        if not all(c["normal"] for c in cases):
            continue
        vector = []
        for metric, factor in SPECS:
            a, b, c, d = (case["metrics"][metric] for case in cases)
            vector.append(((c-a)+(d-b))/2 if factor == "catalogue" else ((b-a)+(d-c))/2)
        effects[key] = vector
    blocks = []
    for seed in sorted({g["seed"] for g in groups}):
        keys = [g["id"] for g in groups if g["seed"] == seed]
        if all(k in effects for k in keys):
            blocks.append([fmean(xs) for xs in zip(*(effects[k] for k in keys))])
    # With eight development seeds, 95% requires all eight complete.
    ci = intervals(blocks) if len(blocks) == 8 else None
    pooled = []
    for i, (metric, factor) in enumerate(SPECS):
        pooled.append(dict(metric=metric, factor=factor,
                           mean=fmean(v[i] for v in blocks) if blocks else None,
                           ci95=ci[i][:2] if ci else None, ci9875=ci[i][2:] if ci else None))
    return dict(receivedGroups=len(seen), completeSeedBlocks=len(blocks), pooled=pooled,
                eligibleForExploratoryIntervals=ci is not None, captureTotal=captures,
                captureSeeds=len(capture_seeds), missing=[g["id"] for g in groups if g["id"] not in seen])


def compare(expected, actual):
    for k in expected.keys() - {"pooled"}:
        need(expected[k] == actual[k], k)
    for a, b in zip(expected["pooled"], actual["pooled"], strict=True):
        for k in ("metric", "factor"):
            need(a[k] == b[k], k)
        for k in ("mean", "ci95", "ci9875"):
            if a[k] is None:
                need(b[k] is None, k)
                continue
            xs, ys = ([a[k]], [b[k]]) if k == "mean" else (a[k], b[k])
            for x, y in zip(xs, ys, strict=True):
                need(type(y) in (float, int) and math.isclose(x, y, abs_tol=1e-10, rel_tol=0), k)


def verify(directory):
    bridge = Path(__file__).with_name("development-statistics-bridge.mjs")
    data = json.loads(subprocess.check_output(["node", bridge, directory]))
    checked = audit(directory, data["index"])
    expected = calculate(checked["results"])
    compare(expected, data["stats"])
    return dict(schema="phase5-development-statistics-check-v1", finalLocked=True,
                authorization=False, decision="hold", origin=checked["origin"],
                rawHashes={e["id"]: e["sha256"] for e in data["index"]["entries"]}, **expected)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    print(json.dumps(verify(parser.parse_args().directory)))
