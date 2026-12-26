"""Read-only diagnostic for the exact #651 receipt. Not an acceptance gate."""
import argparse
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

from audit_b_development_evidence import expected_groups, need
from audit_development_scores import check_scores

RECEIPT = "bae0a4d3f17195e090acc584ced5ab33f1b610adffca9a856a8871f7016f2064"


def classify(board, inning, stop):
    """Compare adjudicated terminal time to the time play actually stopped."""
    terminal = inning["terminal"]
    captured = inning["reason"] == "capture"
    need(terminal == board["start"] + inning["L"], "duration")
    need(stop == terminal + int(captured), "unexpected receipt delay")
    need(board["events"][-1]["at"] == stop, "stop disagreement")
    result = Counter(innings=1, captures=int(captured), actions=0, sameWait=0, sameMove=0,
                     sameRunner=0, sameHunter=0, sameBelief=0, sameForecast=0,
                     sameRunnerFrame=0, sameHunterFrame=0, sameActionInnings=0,
                     actionsAfterTerminal=0, framesAfterTerminal=0, actionsFromStop=0,
                     framesFromStop=0, mainNoticesFromTerminal=0, issuesFromTerminal=0,
                     achievementsFromTerminal=0)
    for action in board["events"]:
        if action["kind"] != "action":
            continue
        result["actions"] += 1
        at = action["at"]
        result["actionsAfterTerminal"] += at > terminal
        result["actionsFromStop"] += at >= stop
        if captured and at == terminal:
            result["sameActionInnings"] = 1
            result["sameRunner" if action["team"] == inning["runner"] else "sameHunter"] += 1
            result["sameWait" if action["position"]["mode"] == "waiting" else "sameMove"] += 1
    for row in board["researchActions"]:
        if captured and row["at"] == terminal:
            result["sameBelief"] += 1
            result["sameForecast"] += row["predictionAudit"]["required"]
    for key, frames in (("sameRunnerFrame", board["regionNotices"]),
                        ("sameHunterFrame", [h["frame"] for h in board["hunterNotices"]])):
        for frame in frames:
            at = frame["slot"]
            result[key] += captured and at == terminal
            result["framesAfterTerminal"] += at > terminal
            result["framesFromStop"] += at >= stop
    for notice in board["mainNotices"]:
        result["mainNoticesFromTerminal"] += notice["tick"] >= terminal
    for mission in inning["main"]:
        result["issuesFromTerminal"] += mission["start"] >= terminal
        outcome = mission["result"]
        result["achievementsFromTerminal"] += outcome["status"] == "achieved" and outcome["t"] >= terminal
    return result


def measure(match, n):
    need(check_scores(match, n) == n, "unsettled score")
    r = match["result"]
    counts = Counter(matches=1)
    ledger = []
    for b, i in zip(r["boardInnings"], r["innings"], strict=True):
        need(b["inning"] == i["inning"], "inning mismatch")
        stop, = [e["at"] for e in r["timeline"] if e["kind"] == "stop" and e["inning"] == i["inning"]]
        counts.update(classify(b, i, stop))
        for idx, action in enumerate(b["events"]):
            if action["kind"] == "action" and action["position"]["mode"] in ("walking", "on-train"):
                ledger.append(dict(id=json.dumps(["board-p04", i["inning"], idx], separators=(",", ":")),
                                   team=action["team"], at=action["at"], mode=action["position"]["mode"],
                                   charge=0))
                counts["sameFreeMoves"] += action["at"] == i["terminal"] and i["reason"] == "capture"
    need(ledger == r["resourceLedger"], "movement ledger")
    return counts


def audit(directory, receipt_file):
    raw = receipt_file.read_bytes()
    need(hashlib.sha256(raw).hexdigest() == RECEIPT, "wrong receipt")
    receipt = json.loads(raw)
    total = Counter()
    rows = []
    for g in expected_groups():
        key = g["id"]
        raw = (directory / (key + ".json")).read_bytes()
        digest = hashlib.sha256(raw).hexdigest()
        need(digest == receipt["rawHashes"][key], "wrong record")
        record = json.loads(raw)
        need(record["group"] == g and record["origin"] == receipt["origin"], "wrong source")
        for condition, case in zip(g["conditions"], record["cases"], strict=True):
            need(case["condition"] == condition, "condition order")
            counts = measure(case["match"], g["teamCount"])
            rows.append(dict(id=key, sha256=digest, condition=condition, counts=counts))
            total.update(counts)
    need(total["matches"] == 256 and total["innings"] == 640, "incomplete")
    return dict(schema="phase5-capture-timing-651-v1", receiptSha256=RECEIPT,
                source=receipt["origin"], cases=rows, totals=total,
                finalLocked=True, authorization=False, decision="hold")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("receipt", type=Path)
    args = parser.parse_args()
    try:
        result = audit(args.directory, args.receipt)
    except Exception:
        sys.exit("Capture timing audit failed. No report issued.")
    print(json.dumps(result, allow_nan=False))
