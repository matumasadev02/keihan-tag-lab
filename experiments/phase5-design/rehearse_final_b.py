"""Full-size artificial storage regression. No engine invocation or real outcomes."""
import json
import sys
from pathlib import Path

from audit_b_development_evidence import need
from audit_private_decisions import require_private
from final_b_pipeline import Run, bridge, SCENARIOS, digest, encode, publish


def exercise(base, metadata, scenario):
    root = base/scenario
    root.mkdir(mode=0o700)
    run = Run(root, "fixture-"+scenario, metadata, initialize=True)
    keys = list(run.groups)
    entries = [run.save(key) for key in keys[:-1]]
    if scenario == "normal":
        partial = base/"partial.jsonl"
        raw = b"".join(encode(e)+b"\n" for e in entries)
        publish(partial, raw)
        report = run.report(partial, digest(raw))
        need(report["missing"] == keys[-1:] and report["statistics"]["thresholds"] is None
             and len(report["statistics"]["sensitivity"]) == 4
             and "missing-groups" in report["audit"]["reasons"], "missing group")
        run = Run(root, "fixture-normal", metadata)
        run.read(entries[0])
    entries.append(run.save(keys[-1]))
    raw = b"".join(encode(e)+b"\n" for e in entries)
    index = base/(scenario+".jsonl")
    publish(index, raw)
    report = run.report(index, digest(raw))
    stats = report["statistics"]
    reasons = report["audit"]["reasons"]
    expected = {"abnormal-three": ["statistical-coverage"], "gap": ["unverified"], "violation": ["violations"], "no-forecast": ["prediction-unevaluated"],
                "over-limit": ["prediction-limit"]}.get(scenario, [])
    need(reasons == expected and (stats["thresholds"] is None) == bool(expected), "audit hold")
    abnormal = scenario.startswith("abnormal-")
    need(stats["completeSeedBlocks"] == 128-int(abnormal) and len(report["abnormal"]) == int(abnormal),
         "seed exclusion")
    need(report["matches"] == 4096 and report["received"] == 1024 and report["decision"] == "hold"
         and report["finalLocked"] and not report["authorization"], "scope")
    return dict(indexHash=digest(raw), reportHash=digest(encode(report)), missingTrial=scenario == "normal",
                groups=report["received"], matches=report["matches"], blocks=stats["completeSeedBlocks"],
                controls=len(stats["controls"]), reasons=reasons, prediction=report["audit"]["prediction"],
                comparison=stats["thresholds"], decision=report["decision"])


if __name__ == "__main__":
    base = Path(sys.argv[1])
    require_private(base, directory=True)
    need(len(sys.argv) == 2 and not any(base.iterdir()), "private empty fixture directory")
    metadata = json.loads(bridge("contract"))
    results = {s: exercise(base, metadata, s) for s in SCENARIOS}
    print(encode(dict(synthetic=True, finalLocked=True, authorization=False, metadata=metadata,
                      scenarios=results)).decode())
