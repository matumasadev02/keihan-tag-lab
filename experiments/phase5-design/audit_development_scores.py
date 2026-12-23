"""Recompute normal development scores from settled L and capture teams.
Does not establish capture validity, mission effects, rankings or authorization.
"""
import argparse
import hashlib
import json
import sys
from fractions import Fraction
from pathlib import Path

from audit_b_development_evidence import need
from development_receipt import inspect


def check_scores(match, n):
    r = match["result"]
    if r["kind"] != "normal" or any(e["kind"] == "settlement" and e.get("status") == "exception"
                                   for e in r["timeline"]):
        return None
    m = match["manifest"]
    need(n in (2, 3) and (m["K"], m["Q"]) == (8, 16), "development coefficients")
    teams = list("ABC"[:n])
    ledger = r["ledger"]
    rows = ledger["settlements"]
    need(ledger["corrections"] == [] and len(rows) == n, "settlements")
    settled = {x["inning"]: x["payload"]["result"] for x in rows}
    need(len(settled) == n and all(x["match"] == "board-p04" and x["payload"]["revision"] == "r1"
                                   for x in rows), "settlement identity")
    need(sorted(i["runner"] for i in r["innings"]) == teams, "runner rotation")
    runners = {}
    hunters = dict.fromkeys(teams, 0)
    for i in r["innings"]:
        runner = i["runner"]
        s = settled.pop(i["inning"])
        for key in ("kind", "reason", "L", "T", "score", "captureTeams"):
            need(type(i[key]) is type(s[key]) and i[key] == s[key], "ledger mismatch")
        length, caught = s["L"], s["captureTeams"]
        need(s["kind"] == "normal" and type(length) is int and s["T"] == 1800
             and type(caught) is list and len(set(caught)) == len(caught)
             and set(caught) <= set(teams)-{runner}, "score input")
        need((s["reason"] == "cap" and length == 1800 and not caught) or
             (s["reason"] == "capture" and 0 <= length < 1800 and caught), "capture boundary")
        if n == 2:
            def ratio(seconds):
                f = Fraction(seconds, 1800)
                return f"{f.numerator}/{f.denominator}"
            need(s["score"] == dict(runner=ratio(length), hunter=ratio(1800-length)), "pair fractions")
            continue
        # Common denominator 2*T. One or two capturing hunters split equally.
        runners[runner] = str(2*8*length)
        share = 2*16*(1800-length)//len(caught) if caught else 0
        expected = {t: str(share if t in caught else 0) for t in teams}
        need(s["score"] is None and i["allocation"] == expected, "hunter allocation")
        for t in caught:
            hunters[t] += share
    if n == 3:
        need(r["scoreUnitDenominator"] == 3600 and r["runnerTotals"] == runners
             and r["hunterTotals"] == {t: str(v) for t, v in hunters.items()}, "role totals")
    return n


def audit_scores(root, commit):
    receipt = inspect(root, commit)
    need(receipt["inventoryComplete"], "incomplete development inventory")
    checked = skipped = innings = 0
    for key, digest in receipt["rawHashes"].items():
        raw = (root/(key+".json")).read_bytes()
        need(hashlib.sha256(raw).hexdigest() == digest, "source changed")
        group = json.loads(raw)
        for case in group["cases"]:
            value = check_scores(case["match"], group["group"]["teamCount"])
            if value is None:
                skipped += 1
            else:
                checked += 1
                innings += value
    return dict(origin=receipt["origin"], verifiedMatches=checked, excludedMatches=skipped,
                verifiedInnings=innings, finalLocked=True, authorization=False, decision="hold")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--origin-commit", required=True)
    args = parser.parse_args()
    try:
        result = audit_scores(args.directory, args.origin_commit)
    except Exception as exc:
        print("Score verification failed (" + type(exc).__name__ + ")", file=sys.stderr)
        sys.exit(1)
    print(json.dumps(result))
