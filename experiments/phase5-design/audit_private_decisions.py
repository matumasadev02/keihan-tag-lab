"""Verify a frozen development run and private evidence inventory without engine calls."""
import argparse
import gzip
import json
import os
import re
import sys
from collections import Counter
from pathlib import Path

from audit_b_development_evidence import expected_groups, need, summarize
from audit_capture_timing import RECEIPT, measure
from audit_development_statistics import calculate
from audit_h4_development import inspect_case
from final_b_audit_join import LOCK, assess, digest, encode

SCHEMA = "phase5-private-decisions-dev-v1"
MASK = dict(A=0x9e3779b9, B=0x85ebca6b, C=0xc2b2ae35)


def require_private(path, directory=False):
    stat = path.lstat()
    need(not path.is_symlink() and stat.st_uid == os.getuid() and not stat.st_mode & 0o077 and
         (path.is_dir() if directory else path.is_file() and stat.st_nlink == 1), "private path")


def read_bound(path, expected):
    raw = path.read_bytes()
    need(digest(raw) == expected, "digest mismatch")
    return raw


def check_history(d, board, manifest, belief):
    at, team = d["at"], d["team"]
    runner = team == board["runner"]
    regions = manifest["regionConfig"]["regions"]

    def convert(f):
        stations = None if f["region"] is None else sorted(regions[f["region"]])
        return dict(observedAt=f["slot"], publishedAt=f["slot"], stations=stations)

    frames = [] if runner else [f for f in board["regionNotices"] if f["slot"] <= at]
    hunters = [x["frame"] for x in board["hunterNotices"] if x["frame"]["slot"] <= at] if runner else []
    notices = [{k: v for k, v in m.items() if k != "recipients"} for m in board["mainNotices"]
               if team in m["recipients"] and m["tick"] <= at]
    view = d["input"]
    need(d["regionPrefix"] == len(frames) and d["hunterPrefix"] == len(hunters), "history length")
    need(view == dict(version="phase4-step1-v1", teamId=team, at=at, role="runner" if runner else "hunter",
                      ownPosition=view["ownPosition"], publishedLocations=[], actionHints=view["actionHints"],
                      mainNotices=notices, regionNotices=frames[-1:]), "public view")
    need(("runnerHistory" in d) == runner and ("beliefAudit" in d) == belief, "history owner")
    if runner:
        objective = None
        proposal = (board["researchProposalTrace"] or {}).get("proposal")
        config = manifest["researchLoop"]
        if proposal and at >= board["start"]+config["issueOffset"]:
            targets = proposal["stationIds"]
            end = board["start"]+config["deadlineOffset"]-1
            objective = (dict(kind="fixed-station-visit", stationId=targets[0], sampleAt=end)
                         if len(targets) == 1 else
                         dict(kind="research-station-choice", stationIds=targets, sampleAt=end))
        need(d["objective"] == objective, "runner objective")
        stations = sorted(s for members in regions.values() for s in members)
        expected = [dict(id=h, initialStations=stations,
                         history=[convert(f) for f in hunters if f["teamId"] == h]) for h in board["hunters"]]
        need(d["runnerHistory"] == expected, "runner receipts")
    else:
        need(d["objective"] is None, "private objective")
    if belief:
        choice = dict(at=at, history=[convert(f) for f in frames])
        log = d["beliefAudit"]
        forecasts = log["forecasts"]
        need(log["choices"] == [choice] and len(forecasts) <= 1, "belief choice")
        if forecasts:
            times = forecasts[0]["forecastTimes"]
            need(len(times) >= 2 and times[0] == at and all(at < t < board["start"]+1800 for t in times[1:])
                 and forecasts[0] == dict(choice, forecastTimes=times), "forecast receipts")


def check_case(group, case, proof):
    match = case["match"]
    result = match["result"]
    timing = measure(match, group["teamCount"])
    need(proof["condition"] == case["condition"] and proof["matchHash"] == case["summary"]["matchHash"],
         "match binding")
    counts = Counter()
    for board, t in zip(result["boardInnings"], proof["innings"], strict=True):
        stop = board["events"][-1]
        need(t["inning"] == board["inning"] and t["terminalEvent"] == stop and t["safetyTick"] is None
             and t["cap"] == board["start"]+1800, "stop evidence")
        rng = {team: group["seed"] ^ MASK[source] for team, source in
               zip("ABC"[:group["teamCount"]], group["controls"]["rngOrder"], strict=True)}
        rows = iter(board["researchActions"])
        actions = [e for e in board["events"] if e["kind"] == "action"]
        for d, action in zip(t["decisions"], actions, strict=True):
            at, team = d["at"], d["team"]
            need(all(action[k] == d[k] for k in ("at", "team", "actionId"))
                 and board["start"] <= at < stop["at"], "decision order")
            need(d["rngBefore"] == rng[team], "random state")
            rng[team] = (1664525*rng[team]+1013904223) % 2**32
            need(d["rngAfter"] == rng[team], "random advance")
            legal, allowed = d["legalIds"], d["allowedIds"]
            need(legal == [h["actionId"] for h in d["input"]["actionHints"]]
                 and len(legal) == len(set(legal)) and len(allowed) == len(set(allowed))
                 and set(allowed) <= set(legal) and d["actionId"] in allowed, "choice")
            belief = team != board["runner"] and case["condition"]["hunterMode"] == "belief"
            check_history(d, board, match["manifest"], belief)
            if belief:
                row = next(rows)
                required = bool(d["beliefAudit"]["forecasts"])
                need(row["predictionAudit"]["required"] is required and row["rng"] == rng[team]
                     and all(row[k] == d[k] for k in ("team", "at", "actionId")), "prediction evidence")
                counts["forecasts"] += required
            counts["decisions"] += 1
        need(next(rows, None) is None, "unmatched forecast")
        published = [e["receipt"] for e in t["generatedNotices"] if e["kind"] == "continuity"]
        need(published == [n["tick"] for n in board["mainNotices"]]
             and all(at < stop["at"] for at in published), "publication time")
        counts["notices"] += len(published)
    need(counts["decisions"] == proof["boundaryChecks"]["policyInputs"] == timing["actions"]
         and counts["forecasts"] == proof["boundaryChecks"]["forecasts"], "summary")
    counts.update(effective=timing["actions"]-timing["sameWait"]-timing["sameMove"],
                  innings=timing["innings"], matches=1)
    return counts


def verify(base, root, index, index_hash, revision):
    need(re.fullmatch("[0-9a-f]{40}", revision), "revision")
    require_private(root, directory=True)
    require_private(index)
    entries = json.loads(read_bound(index, index_hash))
    receipt = json.loads(read_bound(base/"receipt.json", RECEIPT))
    groups = expected_groups()
    keys = [g["id"] for g in groups]
    need([e["id"] for e in entries] == keys, "partial, reordered or duplicate inventory")
    need({p.name for p in root.iterdir()} == {k+".json.gz" for k in keys}, "unexpected file")
    counts, cases, results = Counter(), [], []
    for group, entry in zip(groups, entries, strict=True):
        key = group["id"]
        original = receipt["rawHashes"][key]
        record = json.loads(read_bound(base/"records"/(key+".json"), original))
        path = root/(key+".json.gz")
        require_private(path)
        compressed = read_bound(path, entry["sha256"])
        need(len(compressed) == entry["bytes"], "size")
        packet = json.loads(gzip.decompress(compressed))
        proofs = packet.pop("cases")
        source = receipt["origin"]
        meta = dict(schema=SCHEMA, id=key, receiptHash=RECEIPT, source=source,
                    rawHash=original, origin=dict(source, commit=revision), **LOCK)
        need(encode(packet) == encode(meta) == encode({k: entry[k] for k in meta}), "source or run mismatch")
        need(record["group"] == group and record["origin"] == source, "source group")
        summaries = []
        for cond, case, proof in zip(group["conditions"], record["cases"], proofs, strict=True):
            need(case["condition"] == cond, "condition")
            counts.update(check_case(group, case, proof))
            summary = summarize(group, case)
            summaries.append(summary)
            n = group["teamCount"]
            cases.append(dict(inspect_case(case), normal=True, prediction=summary["prediction"],
                              scoreInnings=dict(target=n, verified=n, violations=0,
                                                unverified=0, notApplicable=None)))
        results.append(dict(id=key, cases=summaries))
    need(calculate(results) == receipt["statistics"], "development statistics")
    gate = assess(cases, missing=False, intervals=True)
    need(gate["prediction"]["required"] == counts["forecasts"], "denominator")
    return dict(schema=SCHEMA, revision=revision, indexHash=index_hash, groups=len(groups), counts=dict(counts),
                originalAudit=gate, thresholds=None, **LOCK)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("base", "root", "index"):
        parser.add_argument(name, type=Path)
    parser.add_argument("index_hash")
    parser.add_argument("revision")
    try:
        print(json.dumps(verify(**vars(parser.parse_args())), sort_keys=True, allow_nan=False))
    except Exception as exc:
        sys.exit("Private verification failed (" + type(exc).__name__ + ")")
