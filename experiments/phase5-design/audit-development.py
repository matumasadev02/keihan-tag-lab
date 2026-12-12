"""Independent read-only audit of the frozen development collection and statistics.
Usage: python3 audit-development.py COLLECTION STATISTICS
No simulator invocation; final seeds are rejected.
"""
import collections
import hashlib
import itertools
import json
import math
from pathlib import Path
import statistics
import sys

PROFILES = ("reference", "later", "frequent", "original")
MODES = ("lookahead", "public-control", "public-greedy", "avoidance")
SEEDS = range(100054, 100062)
METRICS = ("survival", "achieved", "captures", "issued")
COMPARISONS = ((MODES[0], MODES[1]), (MODES[1], MODES[2]),
               (MODES[2], MODES[3]), (MODES[0], MODES[3]))
ORIGIN = dict(commit="0711d6176c80f8b4fa0470d671a0366110e26d21",
              protocolHash="f6f5548d03dd79d7b22b98d6c61096dfadfeb87effae9aed843c173942e7b131",
              node="v22.14.0", platform="linux", arch="x64")

def require(ok, message):
    if not ok:
        raise ValueError(message)

def interval(xs):
    state = 80391
    draws = []
    for _ in range(10000):
        total = 0
        for _ in xs:
            state = (state * 1664525 + 1013904223) & 0xffffffff
            total += xs[(state * len(xs)) // 4294967296]
        draws.append(total / len(xs))
    draws.sort()
    def quantile(q):
        pos = (len(draws) - 1) * q
        lo = math.floor(pos)
        return draws[lo] + (draws[math.ceil(pos)] - draws[lo]) * (pos - lo)
    return [quantile(.025), quantile(.975)]

def audit(collection, stats):
    require(collection["schema"] == "phase5-balance-collection-v1" and
            stats["schema"] == "phase5-development-statistics-v1", "schema")
    require(collection["origin"] == stats["origin"] == ORIGIN, "provenance")
    require(collection["expected"] == collection["complete"] == stats["expectedGroups"]
            == stats["completeGroups"] == 64 and not collection["missing"], "completeness")
    require(stats["draws"] == 10000 and stats["bootstrapSeed"] == 80391, "bootstrap")
    rows = collection["rows"]
    index = {(r["profile"], r["teamCount"], r["seed"], r["mode"]): r for r in rows}
    require(len(index) == len(rows) == 256 and
            set(index) == set(itertools.product(PROFILES, (2, 3), SEEDS, MODES)), "trial keys")
    for r in rows:
        require(r["encounter"] == "verified" and r["kind"] == "normal", "normal trial")
        n = r["teamCount"]
        for k in METRICS:
            m = r["metrics"][k]
            require(m["state"] == "normal" and type(m["value"]) is int and
                    0 <= m["value"] <= n * (1800 if k == "survival" else 1), "metric")
        require(r["metrics"]["achieved"]["value"] <= r["metrics"]["issued"]["value"], "achievement")
        require(len(r["roleAudit"]) == n and sum(i["L"] for i in r["roleAudit"]) ==
                r["metrics"]["survival"]["value"], "role audit")
    pooled = []
    for control, treatment in COMPARISONS:
        target = next(x for x in stats["pooled"] if (x["control"], x["treatment"]) == (control, treatment))
        require(target["eligible"] and target["completeSeedBlocks"] == 8, "seed blocks")
        metrics = {}
        for k in METRICS:
            xs = [statistics.mean(
                (index[p,t,s,treatment]["metrics"][k]["value"] -
                 index[p,t,s,control]["metrics"][k]["value"]) /
                (t * (1800 if k == "survival" else 1))
                for p in PROFILES for t in (2, 3)) for s in SEEDS]
            mean, ci = statistics.mean(xs), interval(xs)
            saved = target["metrics"][k]
            require(abs(mean - saved["mean"]) < 1e-12 and
                    all(abs(x-y) < 1e-12 for x,y in zip(ci,saved["ci95"])), "pooled metric mismatch")
            metrics[k] = dict(mean=mean, ci95=ci)
        pooled.append(dict(control=control, treatment=treatment, metrics=metrics))
    mode_rows = []
    for mode in MODES:
        rs = [r for r in rows if r["mode"] == mode]
        totals = {k: sum(r["metrics"][k]["value"] for r in rs) for k in METRICS}
        three = [r for r in rs if r["teamCount"] == 3]
        slots = {t: [sum(i["hunters"][h] == t for r in three for i in r["roleAudit"])
                     for h in (0,1)] for t in "ABC"}
        require(all(sum(v) == 64 for v in slots.values()), "hunter slots")
        require(all(r["teamTotals"]["denominator"] == 3600 for r in three), "score denominator")
        mode_rows.append(dict(mode=mode, totals=totals,
            meanElapsedMs=statistics.mean(r["measurements"]["elapsedMs"] for r in rs),
            reasons=dict(sum((collections.Counter(r["reasons"]) for r in rs), collections.Counter())),
            failures=dict(sum((collections.Counter(r["failures"]) for r in rs), collections.Counter())),
            hunterSlots=slots, hunterMeanPoints={
                t: statistics.mean(int(r["teamTotals"]["hunter"][t])/3600 for r in three) for t in "ABC"},
            inningLostSeconds=[sum(1800-r["roleAudit"][j]["L"] for r in three) for j in range(3)]))
    primary = pooled[2]["metrics"]
    gate = "statistical-threshold-met" if primary["survival"]["ci95"][0] > 0 and primary["achieved"]["ci95"][0] >= -.05 else "statistical-threshold-not-met"
    require(gate == stats["provisionalStatisticalGate"] and
            stats["adoption"] == "not-authorized-development-only", "development gate")
    return dict(normalTrials=256, verifiedPooledMetrics=16, pooled=pooled,
                modeRows=mode_rows, gate=gate)

if __name__ == "__main__":
    paths = [Path(x) for x in sys.argv[1:]]
    if len(paths) != 2:
        raise SystemExit(__doc__)
    data = [p.read_bytes() for p in paths]
    result = audit(*(json.loads(x) for x in data))
    result["inputSha256"] = [hashlib.sha256(x).hexdigest() for x in data]
    print(json.dumps(result, indent=2))
