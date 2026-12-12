"""One frozen 200-QID round, explicit owner authorization required for network."""
import argparse
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import re
import tempfile
import time

BASE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("target",BASE/"wikidata-target-fetch.py")
target=importlib.util.module_from_spec(spec)
spec.loader.exec_module(target)
cat=target.catalogue
pilot=target.pilot
stage=target.stage
EVIDENCE=BASE/"frontier-fixed-fetch-evidence-2026-12-12.json"
PURPOSE="bounded-classification-completion-only"

def checked(path,sha,size=None):
    if path.is_symlink() or not path.is_file():
        raise ValueError("regular file required")
    raw=path.read_bytes()
    import hashlib
    if hashlib.sha256(raw).hexdigest()!=sha or (size is not None and len(raw)!=size):
        raise ValueError("fixed input mismatch")
    return json.loads(raw)

def validate(c,p,e):
    if (c.get("schema")!="phase5-poi-frontier-candidate-plan-v1" or
            p.get("schema")!="phase5-frontier-fetch-preflight-v1" or
            c.get("status")!="offline-candidates-only" or p.get("status")!="preflight-only" or
            p.get("candidateSha256")!=e["candidateSha256"] or
            any(x.get("head")!=e["head"] or x.get("budget")!=200 or
                x.get("fetchAuthorized") is not False or x.get("missionEligible") is not False for x in (c,p)) or
            c.get("pairCount")!=e["pairCount"] or p.get("endpoint")!=pilot.ENDPOINT or
            p.get("maxBatchSize")!=50 or p.get("maxAttemptsPerBatch")!=pilot.MAX_ATTEMPTS or
            p.get("maxResponseBytes")!=pilot.MAX_BYTES or p.get("minimumBatchIntervalSeconds")!=5):
        raise ValueError("fixed plan mismatch")
    qids=[x["qid"] for x in c["candidates"]]
    batches=pilot.plan_batches(qids)
    if len(qids)!=200 or len(batches)!=4 or any(len(x)!=50 for x in batches) or batches!=p["batches"]:
        raise ValueError("fixed batch mismatch")
    return batches

def approval_ok(a,e):
    return (isinstance(a,dict) and set(a)=={"schema","candidateSha256","preflightSha256","budget","purpose","approved","ownerDecisionReference"} and
        a["schema"]=="phase5-frontier-owner-approval-v1" and a["candidateSha256"]==e["candidateSha256"] and
        a["preflightSha256"]==e["preflightSha256"] and type(a["budget"]) is int and a["budget"]==200 and
        a["purpose"]==PURPOSE and a["approved"] is True and isinstance(a["ownerDecisionReference"],str) and
        bool(a["ownerDecisionReference"].strip()))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("candidate",type=Path)
    p.add_argument("preflight",type=Path)
    p.add_argument("--approval",type=Path)
    p.add_argument("--fetch",action="store_true")
    p.add_argument("--max-new-batches",type=int,default=1)
    args=p.parse_args()
    if not 1<=args.max_new_batches<=4:
        raise ValueError("batch limit must be 1..4")
    repo=BASE.parents[1]
    if not all(x.is_absolute() and not x.is_symlink() for x in (args.candidate,args.preflight)):
        raise ValueError("absolute nonsymlink inputs required")
    e=json.loads(EVIDENCE.read_text(encoding="utf-8"))
    if e["fetchAuthorized"] is not False or e["missionEligible"] is not False:
        raise ValueError("invalid fixed evidence")
    c=checked(args.candidate,e["candidateSha256"],e["candidateBytes"])
    pre=checked(args.preflight,e["preflightSha256"],e["preflightBytes"])
    batches=validate(c,pre,e)
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    if not args.fetch:
        if args.approval is not None:
            raise ValueError("approval applies to explicit fetch only")
        print(json.dumps(dict(status="offline-verified",budget=200,batches=4,fetchAuthorized=False,missionEligible=False)))
        return
    if args.approval is None or not args.approval.is_absolute() or args.approval.is_symlink() or not args.approval.is_file():
        raise ValueError("separate owner approval record required")
    approval_raw=args.approval.read_bytes()
    if not approval_ok(json.loads(approval_raw),e):
        raise ValueError("owner approval does not match fixed scope")
    import hashlib
    approval_sha=hashlib.sha256(approval_raw).hexdigest()
    ua=os.environ.get("KEIHAN_WIKIDATA_USER_AGENT","")
    if not ua.startswith("KeihanTagLab/") or not ua.isascii() or any(ord(c)<32 or ord(c)>126 for c in ua) or not re.search(r"\([^()]+\)",ua):
        raise ValueError("set KEIHAN_WIKIDATA_USER_AGENT")
    # Single canonical directory, never choose a new output per run.
    root=Path.home()/"keihan-tag-geodata"
    if root.is_symlink() or not root.is_dir():
        raise ValueError("fixed local data root required")
    root=root.resolve(strict=True)
    out=root/"frontier-fixed-round-20261212"
    for x in (repo,args.candidate.resolve(strict=True),args.preflight.resolve(strict=True),args.approval.resolve(strict=True)):
        stage.separate(x,out)
    if out.is_symlink() or (out.exists() and not out.is_dir()):
        raise ValueError("invalid output")
    out.mkdir(mode=0o700,exist_ok=True)
    fd=os.open(out/".lock",os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW,0o600)
    with os.fdopen(fd,"r+") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        manifest=dict(schema="phase5-frontier-fixed-manifest-v1",candidateSha256=e["candidateSha256"],
            preflightSha256=e["preflightSha256"],approvalSha256=approval_sha,batches=batches,
            endpoint=pilot.ENDPOINT,license="CC0-1.0",missionEligible=False)
        mp=out/"manifest.json"
        if mp.exists() or mp.is_symlink():
            if cat.read_json(stage.read_regular(out,"manifest.json"))!=manifest:
                raise ValueError("resume manifest mismatch")
        else:
            if any(x.name!=".lock" for x in out.iterdir()):
                raise ValueError("new round directory not empty")
            pilot.write_json(mp,manifest)
        msha=stage.file_hash(mp)
        start=time.monotonic()
        completed=target.run_checkpoints(out,batches,True,args.max_new_batches,ua)
        if (stage.file_hash(mp)!=msha or stage.file_hash(args.candidate)!=e["candidateSha256"] or
            stage.file_hash(args.preflight)!=e["preflightSha256"] or stage.file_hash(args.approval)!=approval_sha or
            stage.run_git(repo,"rev-parse","HEAD")!=head or stage.run_git(repo,"status","--porcelain")):
            raise ValueError("inputs changed; preserve checkpoints for investigation")
        summary=cat.summarize(completed,batches)
        summary["status"]="frontier-responses-complete" if len(completed)==4 else "partial"
        result=dict(schema="phase5-frontier-fixed-fetch-report-v1",head=head,
            manifestSha256=msha,candidateSha256=e["candidateSha256"],preflightSha256=e["preflightSha256"],
            approvalSha256=approval_sha,license="CC0-1.0",**summary,elapsedThisRunSeconds=time.monotonic()-start,
            limitations=["fixed one-round set only; no recursive expansion",
                "approval record is an operator assertion, not cryptographic authentication",
                "do not delete or recreate round directory; no verified semantics or mission eligibility"])
        with tempfile.NamedTemporaryFile(mode="w",encoding="utf-8",prefix="frontier-fetch-report-",suffix=".json",dir=out,delete=False) as f:
            json.dump(result,f,ensure_ascii=False,indent=2)
            f.write("\n")
        print(json.dumps(result,ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
