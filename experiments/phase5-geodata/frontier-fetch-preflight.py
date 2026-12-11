"""Offline preflight for a single bounded classification fetch; never authorizes requests."""
import argparse
import importlib.util
import json
from pathlib import Path
import re

BASE=Path(__file__).resolve().parent
def load(name):
    spec=importlib.util.spec_from_file_location(name,BASE/(name+".py"))
    m=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m
plan=load("poi-frontier-candidate-plan")
pilot=load("wikidata-pilot")
stage=pilot.stage

def prepare(candidate, ranked, frontier, requested, pe, he):
    expected=dict(schema="phase5-poi-frontier-candidate-plan-v1",
        priorityReportSha256=pe["reportSha256"],priorityOutputSha256=pe["outputSha256"],
        frontierSha256=he["files"]["frontier.jsonl"]["sha256"],
        initialAttributeSha256=he["initialAttributeSha256"],additionalAttributeSha256=he["additionalAttributeSha256"],
        status="offline-candidates-only",sourceLicense=pe["license"],
        attributeSourceLicense=pe["attributeSourceLicense"],attribution=pe["attribution"])
    if any(candidate.get(k)!=v for k,v in expected.items()) or candidate.get("fetchAuthorized") is not False or candidate.get("missionEligible") is not False:
        raise ValueError("candidate identity or scope mismatch")
    budget=candidate["budget"]
    selected=plan.select(ranked,frontier,requested,budget)
    expected_count=next(x["poiRootFrontierPairsSelected"] for x in pe["budgetComparisons"]["poiRoots"] if x["budget"]==budget)
    if selected!=candidate["candidates"] or type(candidate["pairCount"]) is not int or candidate["pairCount"]!=expected_count or sum(r["poiRootCount"] for r in selected)!=expected_count:
        raise ValueError("candidate selection mismatch")
    return pilot.plan_batches([x["qid"] for x in selected])

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("candidate","priority","hierarchy","initial","additional","output"):
        p.add_argument(name,type=Path)
    p.add_argument("--candidate-sha",required=True)
    a=p.parse_args()
    paths=[a.candidate,a.priority,a.hierarchy,a.initial,a.additional,a.output]
    if not all(x.is_absolute() for x in paths) or not re.fullmatch(r"[0-9a-f]{64}",a.candidate_sha):
        raise ValueError("absolute paths and recorded SHA required")
    repo=BASE.parents[1]
    inputs=[x.resolve(strict=True) for x in paths[:-1]]
    out=a.output.parent.resolve(strict=True)/a.output.name
    if a.candidate.is_symlink():
        raise ValueError("regular candidate required")
    for x in [repo,*inputs]:
        stage.separate(x,out)
    if out.exists() or out.is_symlink():
        raise ValueError("new output required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    pe=json.loads((BASE/"poi-frontier-priority-evidence-2026-12-12.json").read_text(encoding="utf-8"))
    he=json.loads((BASE/"hierarchy-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    c,pr,hi,ini,ext=inputs
    raw=plan.checked(c,a.candidate_sha)
    candidate=json.loads(raw)
    stage.run_git(repo,"merge-base","--is-ancestor",candidate["head"],head)
    if pe["hierarchyReportSha256"]!=he["reportSha256"]:
        raise ValueError("evidence chain mismatch")
    plan.checked(pr/"priority-report.json",pe["reportSha256"],pe["reportBytes"])
    plan.checked(hi/"hierarchy-report.json",he["reportSha256"],he["reportBytes"])
    ranked=plan.rows(plan.checked(pr/"poi-frontier-priority.jsonl",pe["outputSha256"],pe["outputBytes"]))
    f=he["files"]["frontier.jsonl"]
    frontier=plan.rows(plan.checked(hi/"frontier.jsonl",f["sha256"],f["bytes"]))
    initial=plan.rows(plan.checked(ini/"attribute-candidates.jsonl",he["initialAttributeSha256"]))
    additional=plan.rows(plan.checked(ext/"target-attribute-candidates.jsonl",he["additionalAttributeSha256"]))
    batches=prepare(candidate,ranked,frontier,plan.requested_ids(initial,additional),pe,he)
    result=dict(schema="phase5-frontier-fetch-preflight-v1",head=head,candidateSha256=a.candidate_sha,
        budget=candidate["budget"],batches=batches,endpoint=pilot.ENDPOINT,maxBatchSize=pilot.BATCH_SIZE,
        maxAttemptsPerBatch=pilot.MAX_ATTEMPTS,maxResponseBytes=pilot.MAX_BYTES,minimumBatchIntervalSeconds=5,
        status="preflight-only",fetchAuthorized=False,missionEligible=False,license="CC0-1.0",
        limitations=["not a fetch manifest; no communication","separate owner authorization and reviewed execution required",
                     "one fixed candidate set; no recursive expansion"])
    pilot.write_json(out,result)
    print(json.dumps(dict(status=result["status"],batches=len(batches),budget=result["budget"],preflightSha256=stage.file_hash(out)),indent=2))

if __name__=="__main__":
    main()
