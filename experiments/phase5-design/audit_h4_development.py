"""Read-only partial H4 checks on development evidence. Never grants acceptance."""
import argparse
import hashlib
import json
from pathlib import Path

from audit_b_development_evidence import audit, need


def count(outcomes, empty_reason):
    values = list(outcomes)
    missing = values.count(None)
    return dict(target=len(values), verified=len(values)-missing,
                violations=values.count(False), unverified=missing,
                notApplicable=empty_reason if not values else None)


def recorded_choices(boards):
    # Missing lists count as one gap per inning. Unknown decision counts stay unknown.
    for board in boards:
        actions = board.get("runnerAvoidanceActions")
        if not isinstance(actions, list):
            yield None
            continue
        for action in actions:
            allowed = action.get("allowedIds")
            choice = action.get("actionId")
            if not isinstance(allowed, list) or choice is None:
                yield None
            else:
                yield choice in allowed


def inspect_case(case):
    result = case["match"]["result"]
    boards = result["boardInnings"]
    innings = result["innings"]
    need(len(boards) == len(innings), "incomplete board alignment")
    normal = result["kind"] == "normal" and not any(
        event["kind"] == "settlement" and event.get("status") == "exception"
        for event in result["timeline"])
    return dict(condition=case["condition"],
                recordedRunnerMembership=count(recorded_choices(boards), "no recorded choices"),
                issuedProposal=count(
                    (bool((b.get("researchProposalTrace") or {}).get("proposal"))
                     for i, b in zip(innings, boards)
                     if any(m["start"] < i["terminal"] for m in i["main"])),
                    "no issued main mission"),
                normalScore=count([True] if normal else [], "abnormal match excluded"),
                # One coverage obligation per match, including empty and aborted traces.
                **{name: count([None], None) for name in (
                    "independentLegality", "permittedObservation", "safetyAndPendingCapture",
                    "noticeAndEvidence")})


def report(directory, collection):
    # Existing independent arithmetic, condition, origin and hash checks fail closed.
    checked = audit(directory, collection)
    cases = []
    required = exhausted = 0
    for entry, group in zip(collection["entries"], checked["results"], strict=True):
        raw = (directory / (group["id"]+".json")).read_bytes()
        need(hashlib.sha256(raw).hexdigest() == entry["sha256"], "changed during audit")
        for case, verified in zip(json.loads(raw)["cases"], group["cases"], strict=True):
            cases.append(dict(id=group["id"], sha256=entry["sha256"], **inspect_case(case)))
            prediction = verified["prediction"]
            if prediction:
                required += prediction["required"]
                exhausted += prediction["budgetExhausted"]
    return dict(schema="phase5-h4-development-partial-v1", authorization=False,
                finalLocked=True, decision="hold", origin=checked["origin"],
                missing=checked["missing"], cases=cases,
                prediction=dict(required=required, exhausted=exhausted,
                                rate=exhausted/required if required else None,
                                withinLimit=20*exhausted <= required if required else None))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("collection", type=Path)
    args = parser.parse_args()
    print(json.dumps(report(args.directory, json.loads(args.collection.read_bytes()))))
