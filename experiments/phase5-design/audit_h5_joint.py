"""Offline audit of all new development records. No previous matches or unlock input."""
import argparse
import gzip
import json
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

from audit_b_development_evidence import PROTOCOL, SCHEMA, expected_groups, need, summarize
from audit_capture_timing import measure
from audit_development_statistics import calculate, compare
from audit_h4_development import count
from audit_private_decisions import check_case, read_bound, require_private
from final_b_audit_join import LOCK, assess, encode


def check_regions(match, proof):
    """Verify the synthetic clock from report occurrence, independently of receipt."""
    need(match["scenario"].get("regionContinuity") is True, "continuity mode")
    offsets = match["manifest"]["regionConfig"]["publicationOffsets"]
    counts = Counter()
    for board, trace in zip(match["result"]["boardInnings"], proof["innings"], strict=True):
        stop = board["events"][-1]["at"]
        slots = [board["start"] + offset for offset in offsets if board["start"] + offset < stop]
        for at, frame, token in zip(slots, board["regionNotices"], trace["regionProofs"], strict=True):
            need(frame["slot"] == at and frame["teamId"] == board["runner"], "frame identity")
            pending = any(r["occurredAt"] <= at for r in board["records"])
            if pending:
                need(token is None and frame["region"] is None and frame["observedAt"] is None,
                     "unconfirmed disclosure")
                counts["withheld"] += 1
            else:
                expected = dict(issuer="synthetic-clock", match="board-p04", inning=board["inning"],
                                runner=board["runner"], through=at, receivedAt=at, continuing=True)
                need(encode(token) == encode(expected), "regional confirmation")
                counts["confirmed"] += 1
            counts["slots"] += 1
            counts["known"] += frame["region"] is not None
    return counts


def coverage(condition, summary, checks, counts, timing, regions=None):
    """One obligation per recorded match and topic, one score check per inning.

    Called only after JS replay of the exact compressed bytes and Python checks.
    Stopping, observation and notices refer to these simulated normal traces.
    """
    n = counts["innings"]
    need(summary["normal"] and n == timing["innings"] == checks["stops"], "normal stops")
    need(checks["movements"] == checks["policyInputs"] == counts["decisions"] == timing["actions"],
         "decision coverage")
    need(checks["captures"] == timing["captures"] == summary["captures"], "captures")
    need(checks["runnerInputs"] == summary["recordedAllowedChoices"], "runner coverage")
    need(checks["forecasts"] == counts["forecasts"] == (summary["prediction"] or {}).get("required", 0),
         "prediction coverage")
    # Terminal precedes receipt by one tick on capture. Preserve the cost of
    # choices in that tick. A concurrent regional frame still needs review.
    pending = timing["sameRunnerFrame"] + timing["sameHunterFrame"]
    if regions is not None:
        # Only runner frames actually masked and verified above leave the gap count.
        need(regions["withheld"] == timing["sameRunnerFrame"], "withheld frame count")
        pending -= regions["withheld"]
    timely = not any(timing[k] for k in ("actionsAfterTerminal", "actionsFromStop",
                                         "framesAfterTerminal", "framesFromStop"))
    notices = not any(timing[k] for k in ("mainNoticesFromTerminal", "issuesFromTerminal",
                                          "achievementsFromTerminal"))
    return dict(condition=condition, normal=True, prediction=summary["prediction"],
                independentLegality=count([True], None),
                permittedObservation=count([None if pending else True], None),
                safetyAndPendingCapture=count([timely], None),
                noticeAndEvidence=count([notices], None),
                scoreInnings=count([True]*n, None))


def verify(root, index, index_hash, revision, continuity=False):
    need(re.fullmatch("[a-f0-9]{40}", revision), "revision")
    require_private(root, directory=True)
    require_private(index)
    entries = [json.loads(line) for line in read_bound(index, index_hash).splitlines()]
    groups = expected_groups()
    keys = [g["id"] for g in groups]
    need([e["id"] for e in entries] == keys, "inventory")
    origin = dict(commit=revision, protocolHash=PROTOCOL, node="v22.14.0", platform="linux", arch="x64")
    schema = "phase5-confirmed-dev-v1" if continuity else "phase5-joint-dev-v1"
    header = dict(schema=schema, synthetic=False, origin=origin, **LOCK)
    bridge = Path(__file__).resolve().with_name("h5-joint.mjs")
    command = ["node", bridge, "collect", root, index, index_hash, revision]
    if continuity:
        command.append("--continuity")
    replay = json.loads(subprocess.check_output(command))
    stats = replay.pop("stats")
    auditor = replay.pop("auditor")
    need(encode(replay) == encode(dict(header, indexHash=index_hash)), "replay identity")

    counts, timing = Counter(), Counter()
    rows, results = [], []
    totals = Counter()
    for group, entry in zip(groups, entries, strict=True):
        key = group["id"]
        path = root/(key+".json.gz")
        require_private(path)
        compressed = read_bound(path, entry["sha256"])
        need(len(compressed) == entry["bytes"], "size")
        packet = json.loads(gzip.decompress(compressed))
        record, proofs = packet.pop("record"), packet.pop("proofs")
        need(encode(packet) == encode(header), "joint source")
        cases = record.pop("cases")
        need(encode(record) == encode(dict(schema=SCHEMA, group=group, origin=origin,
                                          synthetic=False, authorization=False, finalLocked=True)), "group")
        summaries = []
        for condition, case, proof in zip(group["conditions"], cases, proofs, strict=True):
            need(case["condition"] == condition, "condition")
            checked = check_case(group, case, proof)
            summary = summarize(group, case)
            times = measure(case["match"], group["teamCount"])
            regions = check_regions(case["match"], proof) if continuity else None
            row = coverage(condition, summary, proof["boundaryChecks"], checked, times, regions)
            if continuity:
                totals.update(regions)
                row["regionalChecks"] = dict(regions)
            rows.append(dict(row, id=key, sha256=entry["sha256"], matchHash=case["summary"]["matchHash"],
                             counts=dict(checked), timing=dict(times)))
            counts.update(checked)
            timing.update(times)
            summaries.append(summary)
        results.append(dict(id=key, cases=summaries))

    independent = calculate(results)
    compare(independent, stats)
    gate = assess(rows, missing=bool(independent["missing"]),
                  intervals=independent["eligibleForExploratoryIntervals"])
    need(gate["prediction"]["required"] == counts["forecasts"], "denominator")
    return dict(schema="phase5-confirmed-dev-report-v1" if continuity else "phase5-joint-dev-report-v1",
                origin=origin, auditor=auditor, **({"regionalChecks": dict(totals)} if continuity else {}),
                indexHash=index_hash, scope="recorded-normal-development-only",
                counts=dict(counts), timing=dict(timing), cases=rows, statistics=independent,
                audit=gate, thresholds=None, **LOCK)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("index", type=Path)
    parser.add_argument("index_hash")
    parser.add_argument("revision")
    parser.add_argument("--continuity", action="store_true")
    try:
        print(json.dumps(verify(**vars(parser.parse_args())), sort_keys=True, allow_nan=False))
    except Exception as exc:
        sys.exit("Joint verification failed (" + type(exc).__name__ + ")")
