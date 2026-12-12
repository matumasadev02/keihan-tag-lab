"""Independent, read-only analysis of the reviewed #539 development experiment."""
import argparse
import hashlib
import itertools
import json
import math
import random
from pathlib import Path

COMMIT = "f09bf99e0fb24474835f04cb9b7699ebcb037a7a"
SEEDS = range(100054, 100062)
CONTROLS = [
    dict(allocation=a, rngOrder=r, phaseOffset=p)
    for a, r, p in [
        ("fixed", "ABC", 0), ("cycle-forward", "ABC", 0),
        ("cycle-reverse", "ABC", 0), ("cycle-forward", "BCA", 0),
        ("cycle-forward", "CAB", 0), ("cycle-forward", "ABC", 120),
        ("cycle-forward", "ABC", 240),
    ]
]


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def plan():
    result = []
    for profile, seed in itertools.product(("reference", "original"), SEEDS):
        for n, issue, window in itertools.product((2, 3), (1, 600), (300, 600)):
            result.append(dict(id=f"mission-{profile}-{seed}-{n}-{issue}-{window}",
                               kind="mission", profile=profile, seed=seed,
                               teamCount=n, issue=issue, window=window,
                               conditions=[dict(catalogueMode=m) for m in ("fixed", "expanded")]))
        result.append(dict(id=f"fairness-{profile}-{seed}", kind="fairness",
                           profile=profile, seed=seed, teamCount=3, issue=1,
                           window=600, conditions=CONTROLS))
    return result


def protocol_hash(groups):
    value = dict(schema="phase5-closed-loop-fairness-v1", plan=groups,
                 mission=dict(offsets=[1, 600], windows=[300, 600],
                              catalogues=["fixed", "expanded"], difficulty=500,
                              publication=[1, 300, 600, 900, 1200, 1500],
                              maxCatalogueNodes=50000, maxMetricNodes=50000),
                 prediction=dict(aggregatePredictionContext=True, maxPredictionStates=20000),
                 runnerMode="public-greedy", finalLocked=True)
    return hashlib.sha256(json.dumps(value, separators=(",", ":")).encode()).hexdigest()


def load(path):
    raw = Path(path).read_bytes()
    return json.loads(raw), hashlib.sha256(raw).hexdigest()


def metrics(row, n, condition, kind):
    require(type(row["normal"]) is bool and row["condition"] == condition, "row contract")
    innings = row["innings"]
    for i in innings:
        require(type(i["issued"]) is int and type(i["achieved"]) is int
                and 0 <= i["achieved"] <= i["issued"], "issuance/achievement")
        require(not i["issued"] or i["proposal"], "issued without proposal")
    if not row["normal"]:
        return None
    require(row["kind"] == "normal" and len(innings) == n
            and len({i["runner"] for i in innings}) == n, "normal roles")
    require(all(0 <= i["L"] <= 1800 for i in innings), "duration")
    result = dict(survival=sum(i["L"] for i in innings)/(1800*n),
                  captures=sum(i["reason"] == "capture" for i in innings)/n,
                  issued=sum(i["issued"] for i in innings)/n,
                  achieved=sum(i["achieved"] for i in innings)/n,
                  elapsedMs=row["elapsedMs"])
    require(math.isfinite(result["elapsedMs"]) and result["elapsedMs"] >= 0, "elapsed")
    if n == 3:
        denominator = row["scoreUnitDenominator"]
        require(denominator > 0, "score denominator")
        for team in "ABC":
            result["hunter"+team] = int(row["hunterTotals"][team])/denominator
            result["runner"+team] = int(row["runnerTotals"][team])/denominator
            require(sum(int(i["allocation"].get(team, 0)) for i in innings)
                    == int(row["hunterTotals"][team]), "hunter total")
        for i in innings:
            require(sum(map(int, i["allocation"].values()))
                    == (32*(1800-i["L"]) if i["reason"] == "capture" else 0),
                    "allocation conservation")
        if kind == "fairness" and condition["allocation"] != "fixed":
            station_pairs = [sorted(i["hunterStations"][t] for i in innings
                                    if i["runner"] != t) for t in "ABC"]
            require(len(station_pairs[0]) == 2 and len(set(station_pairs[0])) == 2
                    and all(p == station_pairs[0] for p in station_pairs), "station balance")
    return result


def equivalent(a, b):
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(equivalent(a[k], b[k]) for k in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(equivalent(x, y) for x, y in zip(a, b))
    if type(a) in (int, float) and type(b) in (int, float):
        return math.isclose(a, b, rel_tol=1e-10, abs_tol=1e-10)
    return type(a) is type(b) and a == b


def analyze(collection, summary):
    groups = plan()
    origin = dict(commit=COMMIT, protocolHash=protocol_hash(groups),
                  node="v22.14.0", platform="linux", arch="x64")
    require(collection["schema"] == "phase5-closed-loop-fairness-collection-v1"
            and collection["origin"] == origin, "collection provenance")
    require(collection["summary"] == summary and collection["missing"] == [],
            "summary mismatch or incomplete collection")
    records = collection["records"]
    require(len(records) == len(groups) == 144, "group count")
    by_id = {r["group"]["id"]: r for r in records}
    require(len(by_id) == 144 and set(by_id) == {g["id"] for g in groups}, "group identity")
    comparisons = []
    strata = {}
    for g in groups:
        r = by_id[g["id"]]
        require(r["schema"] == "phase5-closed-loop-fairness-group-v1"
                and r["origin"] == origin and r["group"] == g
                and len(r["rows"]) == len(g["conditions"]), "group provenance")
        rows = [metrics(row, g["teamCount"], c, g["kind"])
                for row, c in zip(r["rows"], g["conditions"])]
        for j in range(1, len(rows)):
            k = 0 if g["kind"] == "mission" or j < 3 else 1
            a, b = rows[k], rows[j]
            normal = a is not None and b is not None
            delta = {key: b[key]-a[key] for key in a} if normal else None
            c = dict(group=g["id"], kind=g["kind"], profile=g["profile"], seed=g["seed"],
                     teamCount=g["teamCount"], issue=g["issue"], window=g["window"],
                     control=g["conditions"][k], treatment=g["conditions"][j],
                     normal=normal, controlMetrics=a, treatmentMetrics=b, delta=delta)
            comparisons.append(c)
            key = (g["kind"], g["profile"], g["teamCount"], g["issue"], g["window"], j)
            strata.setdefault(key, []).append(c)
    require(len(comparisons) == 224 and sum(len(r["rows"]) for r in records) == 368,
            "comparison or match count")
    expected = dict(expectedGroups=144, receivedGroups=144, expectedMatches=368,
                    receivedMatches=368, comparisons=comparisons,
                    adoption="development-only-final-locked")
    require(equivalent(summary, expected), "independent summary mismatch")
    output = []
    for key, pairs in strata.items():
        valid = [p for p in pairs if p["normal"]]
        require(len(pairs) == 8 and {p["seed"] for p in pairs} == set(SEEDS), "stratum seeds")
        # With eight seeds, 95% normal pairs requires all eight.
        qualified = len(valid) / 8 >= 0.95
        item = dict(stratum=list(key), control=pairs[0]["control"],
                    treatment=pairs[0]["treatment"], normalPairs=len(valid),
                    plannedPairs=8, inferenceAllowed=qualified, metrics={})
        if valid:
            for metric in valid[0]["delta"]:
                a = [p["controlMetrics"][metric] for p in valid]
                b = [p["treatmentMetrics"][metric] for p in valid]
                d = [y-x for x, y in zip(a, b)]
                interval = None
                if qualified:
                    rng = random.Random(80391)
                    samples = sorted(sum(rng.choice(d) for _ in d)/len(d) for _ in range(10000))
                    interval = [samples[249], samples[9749]]
                item["metrics"][metric] = dict(control=sum(a)/len(a), treatment=sum(b)/len(b),
                                               pairedDelta=sum(d)/len(d), exploratory95=interval)
            for side in ("control", "treatment"):
                issued = item["metrics"]["issued"][side]
                item[side+"AchievedPerIssued"] = item["metrics"]["achieved"][side]/issued if issued else None
                if key[2] == 3:
                    team_means = [item["metrics"]["hunter"+t][side] for t in "ABC"]
                    item[side+"HunterMeanSpread"] = max(team_means)-min(team_means)
                    item[side+"AllHunterMeansZero"] = all(x == 0 for x in team_means)
        output.append(item)
    return dict(schema="phase5-closed-loop-independent-analysis-v1", origin=origin,
                matches=368, groups=144, comparisons=224, strata=output,
                finalLocked=True, adoption="development-only")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("collection")
    p.add_argument("summary")
    args = p.parse_args()
    collection, collection_hash = load(args.collection)
    summary, summary_hash = load(args.summary)
    report = analyze(collection, summary)
    report.update(collectionSha256=collection_hash, summarySha256=summary_hash)
    print(json.dumps(report, ensure_ascii=False, allow_nan=False, indent=2))


if __name__ == "__main__":
    main()
