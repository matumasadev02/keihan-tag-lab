"""Independent paired counts and bootstrap cross-check for the frozen B plan."""
import json
import math
import subprocess
from collections import defaultdict
from pathlib import Path
from statistics import fmean

from audit_b_development_evidence import need
from audit_development_statistics import SPECS, intervals
from final_b_audit_join import assess
from final_b_synthetic_store import plan


def effect(metrics, metric, factor):
    a, b, c, d = (m[metric] for m in metrics)
    return ((c-a)+(d-b))/2 if factor == "catalogue" else ((b-a)+(d-c))/2


def check_cells(rows, cells, label):
    expected = defaultdict(list)
    for row in rows:
        expected[label(row["group"])].append(row["metrics"])
    need(len(cells) == len(expected) and {s["key"] for s in cells} == set(expected), "cell keys")
    for cell in cells:
        population = expected[cell["key"]]
        received = [ms for ms in population if ms is not None]
        complete = sum(None not in ms for ms in received)
        pairs = [sum(ms[i] is not None and ms[j] is not None for ms in received)
                 for i, j in ((0, 2), (1, 3), (0, 1), (2, 3))]
        need((cell["expected"], cell["received"], cell["completeNormal"]) ==
             (len(population), len(received), complete), "cell coverage")
        need([v["normal"] for v in cell["pairs"]] == pairs, "pairing")
        need(cell["eligible"] is (20*min([complete]+pairs) >= 19*len(population)), "95% gate")


def statistics(rows):
    js = """
    import {readFileSync} from 'node:fs';
    import {pairedStatistics,thresholds} from './phase5-final-b-analysis-gates.mjs';
    const s=pairedStatistics(JSON.parse(readFileSync(0,'utf8')));
    console.log(JSON.stringify({...s,thresholds:thresholds(s.pooled.map(m=>m.ci9875))}));
    """
    out = subprocess.run(["node", "--input-type=module", "-e", js], input=json.dumps(rows),
                         cwd=Path(__file__).resolve().parent, text=True, stdout=subprocess.PIPE, check=True)
    stats = json.loads(out.stdout)
    need([r["group"] for r in rows] == list(plan()), "fixed order")
    check_cells(rows, stats["strata"], lambda g: f'{g["profile"]}/{g["teamCount"]}')
    check_cells(rows, stats["controls"], lambda g:
                f'{g["profile"]}/{g["teamCount"]}/{g["controls"]["phaseOffset"]}/{g["controls"]["rngOrder"]}')
    complete = defaultdict(list)
    for row in rows:
        if row["metrics"] is not None and None not in row["metrics"]:
            complete[row["group"]["seed"]].append(row)
    blocks = [complete[seed] for seed in sorted(complete) if len(complete[seed]) == 8]
    ready = (all(r["metrics"] is not None for r in rows) and len(blocks) >= 122 and
             all(c["eligible"] for c in stats["controls"]+stats["strata"]))
    need(stats["completeSeedBlocks"] == len(blocks) and stats["eligible"] is ready, "complete blocks")
    vectors = [[fmean(effect(r["metrics"], *spec) for r in block) for spec in SPECS] for block in blocks]
    limits = intervals(vectors) if ready else None
    for k, (spec, result) in enumerate(zip(SPECS, stats["pooled"], strict=True)):
        need(spec == (result["metric"], result["factor"]), "metric order")
        if blocks:
            need(math.isclose(fmean(v[k] for v in vectors), result["mean"], abs_tol=1e-10, rel_tol=0), "mean")
        else:
            need(result["mean"] is None, "empty mean")
        if ready:
            need(all(math.isclose(a, b, abs_tol=1e-10, rel_tol=0) for a, b in
                     zip(limits[k], result["ci95"]+result["ci9875"], strict=True)), "intervals")
        else:
            need(result["ci95"] is result["ci9875"] is None, "incomplete intervals")
    if ready:
        issued, achieved, survival, points = limits[0][2], limits[1][2], limits[2][3], limits[3][2]
        need(stats["thresholds"] == dict(catalogue=issued > .05 and achieved >= -.05,
             hunter=(survival < -.005 or points > .1) and survival <= .005 and points >= -.1), "thresholds")
    stats["teamPoints"] = []
    for n in (2, 3):
        points = [effect(r["metrics"], "hunterPoints", "hunter") for block in blocks
                  for r in block if r["group"]["teamCount"] == n]
        stats["teamPoints"].append(dict(teamCount=n, groups=len(points), points=fmean(points) if points else None,
                                        perInning=fmean(points)/n if points else None))
    return stats


def evaluate(groups, checked, *, development):
    rows, cases, missing, abnormal = [], [], [], []
    for group in groups:
        key = group["id"]
        values = checked.get(key)
        if values is None:
            missing.append(key)
            rows.append(dict(group=group, metrics=None))
            continue
        need([v["condition"] for v in values] == group["conditions"], "arm order")
        for i, v in enumerate(values):
            need(type(v["normal"]) is bool and (v["metrics"] is None) != v["normal"], "abnormal metrics")
            if not v["normal"]:
                abnormal.append(dict(id=key, arm=i, reason=v.get("reason")))
        cases.extend(values)
        rows.append(dict(group=group, metrics=[v["metrics"] for v in values]))
    need(len(checked)+len(missing) == len(groups), "unplanned record")
    stats = None if development else statistics(rows)
    gate = assess(cases, missing=missing, intervals=bool(stats and stats["eligible"]))
    if development:
        gate["reasons"].append("development-only")
    # On any hold keep the coverage evidence, suppress inferential output.
    if stats and gate["reasons"]:
        for key in ("pooled", "thresholds", "teamPoints"):
            stats[key] = None
        if set(gate["reasons"]) - {"missing-groups", "statistical-coverage"}:
            stats["sensitivity"] = None
    return dict(received=len(checked), matches=len(cases), missing=missing, abnormal=abnormal,
                audit=gate, statistics=stats)
