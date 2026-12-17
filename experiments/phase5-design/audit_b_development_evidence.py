"""Independent development-evidence audit. No engine, JS metrics or reserved runs."""
import argparse
import hashlib
import json
import math
from collections import Counter
from fractions import Fraction
from pathlib import Path

SCHEMA = "phase5-b-development-evidence-v1"
PROTOCOL = "1e0b4c530b17d6e77221e22dbdf10af193273c07836b9c926f3b06e49dc53e76"
PROFILES = ["reference", "later", "frequent", "original"]
CONDITIONS = [{"catalogueMode": c, "hunterMode": h}
              for c in ("fixed", "expanded") for h in ("baseline", "belief")]


def need(ok, why):
    if not ok:
        raise ValueError(why)


def expected_groups():
    groups = []
    for p, profile in enumerate(PROFILES):
        for teams in (2, 3):
            orders = ["AB", "BA"] if teams == 2 else ["ABC", "BCA", "CAB"]
            for i in range(8):
                seed = 100054 + i
                k = (i + p * 2 + teams) % (3 * len(orders))
                groups.append(dict(id=f"development-{profile}-{teams}-{seed}", split="development",
                                   profile=profile, teamCount=teams, seed=seed,
                                   controls=dict(allocation="fixed" if teams == 2 else "cycle-forward",
                                                 rngOrder=orders[k % len(orders)],
                                                 phaseOffset=[0, 120, 240][k // len(orders)]),
                                   conditions=CONDITIONS))
    return groups


def compare_metrics(actual, expected):
    if expected is None:
        need(actual is None, "abnormal metrics")
    else:
        need(isinstance(actual, dict) and actual.keys() == expected.keys(), "metric keys")
        need(all(type(actual[k]) in (int, float) and math.isclose(actual[k], float(v),
                 rel_tol=0, abs_tol=1e-10) for k, v in expected.items()), "metric mismatch")


def summarize(group, case):
    m, s, c = case["match"], case["summary"], case["condition"]
    r, config, scenario = m["result"], m["manifest"], m["scenario"]
    teams = list("ABC"[:group["teamCount"]])
    n = len(teams)
    need(scenario["seed"] == group["seed"] and scenario["teamCount"] == n
         and scenario["encounter"] == "verified" and scenario["researchControls"] == group["controls"],
         "scenario mismatch")
    need(config["stationCount"] == 59 and config["clock"]["T"] == 1800
         and all(config["researchLoop"][k] == v for k, v in c.items()), "manifest mismatch")
    normal = r["kind"] == "normal" and not any(
        e["kind"] == "settlement" and e.get("status") == "exception" for e in r["timeline"])
    need(s["normal"] is normal and s["kind"] == r["kind"] and s["reason"] == r["reason"], "result kind")
    issued = achieved = survival = captures = 0
    hunter = Fraction(0)
    allocation = Counter()
    if normal:
        need(len(r["innings"]) == n and sorted(i["runner"] for i in r["innings"]) == teams, "role count")
    for j, i in enumerate(r["innings"]):
        b = r["boardInnings"][j]
        need(b["inning"] == i["inning"], "inning alignment")
        runner, hunters = i["runner"], i.get("hunters", [i.get("hunter")])
        need(runner in teams and sorted(hunters) == [t for t in teams if t != runner], "roles")
        need(type(i["L"]) is int and 0 <= i["L"] <= i["T"] == 1800, "clock")
        ni = sum(x["start"] < i["terminal"] for x in i["main"])
        na = sum((x.get("result") or {}).get("status") == "achieved" for x in i["main"])
        need(0 <= na <= ni <= 1, "mission count")
        need(not ni or (b.get("researchProposalTrace") or {}).get("proposal"), "mission proposal")
        capture = i["reason"] == "capture"
        issued += ni
        achieved += na
        survival += i["L"]
        captures += capture
        if normal and n == 2:
            h = Fraction(i["score"]["hunter"])
            need(h == Fraction(1800-i["L"], 1800), "pair score")
            hunter += 16*h
        if normal and n == 3:
            a = {t: int(v) for t, v in i["allocation"].items()}
            need(set(a) == set(teams) and a[runner] == 0 and min(a.values()) >= 0, "allocation")
            need(sum(a.values()) == (32*(1800-i["L"]) if capture else 0), "allocation conservation")
            allocation.update(a)
    if normal and n == 3:
        need(r["scoreUnitDenominator"] == 3600
             and dict(allocation) == {k: int(v) for k, v in r["hunterTotals"].items()}, "hunter totals")
        hunter = Fraction(sum(allocation.values()), 3600)
    metrics = dict(issued=Fraction(issued,n), achieved=Fraction(achieved,n),
                   survival=Fraction(survival,1800*n), captures=Fraction(captures,n),
                   hunterPoints=hunter) if normal else None
    compare_metrics(s["metrics"], metrics)
    reasons = Counter()
    required = exhausted = decisions = choices = 0
    for b in r["boardInnings"]:
        for a in b.get("runnerAvoidanceActions", []):
            need(a["actionId"] in a["allowedIds"], "recorded allowed action mismatch")
            choices += 1
        for a in b["researchActions"]:
            if c["hunterMode"] == "baseline":
                need(not a.get("predictionAudit"), "baseline audit")
                continue
            audit = a["predictionAudit"]
            reason = a["reason"]
            need(audit["reason"] == reason and audit["required"] is (reason != "no-forecast")
                 and audit["budgetExhausted"] is (reason == "budget-exhausted"), "prediction trace")
            decisions += 1
            required += audit["required"]
            exhausted += audit["budgetExhausted"]
            reasons[reason] += 1
    prediction = dict(decisions=decisions, required=required, budgetExhausted=exhausted,
                      rate=exhausted/required if required else None, reasons=dict(reasons)) if c["hunterMode"] == "belief" else None
    need(s["prediction"] == prediction and s["allowedRunnerChoices"] == choices, "audit summary mismatch")
    return dict(normal=normal, metrics={k: float(v) for k, v in metrics.items()} if metrics else None,
                prediction=prediction, recordedAllowedChoices=choices, captures=captures)


def audit(directory, collection):
    groups = expected_groups()
    by_id = {g["id"]: g for g in groups}
    marker = json.loads((directory/"DEVELOPMENT-EVIDENCE.marker").read_bytes())
    origin = marker["origin"]
    need(marker["schema"] == SCHEMA and origin["protocolHash"] == PROTOCOL
         and origin["node"] == "v22.14.0" and origin["platform"] == "linux" and origin["arch"] == "x64",
         "marker origin")
    need(collection["schema"] == SCHEMA and collection["finalLocked"] is True
         and collection["authorization"] is False and collection["origin"] == origin
         and collection["protocolHash"] == PROTOCOL and collection["expectedGroups"] == 64,
         "collection contract")
    entries = collection["entries"]
    seen = set()
    results = []
    for entry in entries:
        key = entry["id"]
        need(key in by_id and key not in seen, "unknown or duplicate group")
        seen.add(key)
        raw = (directory/(key+".json")).read_bytes()
        need(len(raw) == entry["bytes"] and hashlib.sha256(raw).hexdigest() == entry["sha256"], "raw file hash")
        record = json.loads(raw)
        need(record["schema"] == SCHEMA and record["synthetic"] is False
             and record["authorization"] is False and record["finalLocked"] is True
             and record["origin"] == origin and record["group"] == by_id[key], "record scope")
        cases = record["cases"]
        need([c["condition"] for c in cases] == CONDITIONS, "condition order")
        need([c["summary"] for c in cases] == entry["summaries"], "stored summary differs from index")
        need(all(c["match"]["manifest"]["sourceHashes"] == cases[0]["match"]["manifest"]["sourceHashes"]
                 for c in cases), "board hash mismatch")
        results.append(dict(id=key, cases=[summarize(by_id[key], c) for c in cases]))
    missing = [g["id"] for g in groups if g["id"] not in seen]
    need(collection["missing"] == missing, "missing index")
    need({p.name for p in directory.iterdir()} == {"DEVELOPMENT-EVIDENCE.marker"} |
         {key+".json" for key in seen}, "unexpected or unfinished file")
    return dict(schema="phase5-b-independent-evidence-audit-v1", authorization=False, finalLocked=True,
                origin=origin, receivedGroups=len(seen), missing=missing, results=results,
                limitations=["raw file integrity and independent arithmetic only",
                             "not independent engine replay, action legality, authenticity or secrecy proof"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("collection", type=Path)
    args = parser.parse_args()
    print(json.dumps(audit(args.directory, json.loads(args.collection.read_bytes())), ensure_ascii=False))
