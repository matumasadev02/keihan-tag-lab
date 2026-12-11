"""Resume only the fixed direct-reference request plan; no recursive expansion."""
import argparse
from collections import Counter
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile
import time

spec=importlib.util.spec_from_file_location("catalogue",Path(__file__).with_name("wikidata-catalogue.py"))
catalogue=importlib.util.module_from_spec(spec)
spec.loader.exec_module(catalogue)
pilot=catalogue.pilot
stage=catalogue.stage


def validate_plan(plan,e):
    for k in ("schema","head","attributeSha256","attributeReportSha256","manifestSha256",
              "license","status","missionEligible"):
        if plan[k]!=e[k]:
            raise ValueError("plan identity mismatch: "+k)
    rows=plan["targets"]
    seen=set()
    actions=Counter()
    qids=[]
    for row in rows:
        q=row["qid"]
        if not isinstance(q,str) or not pilot.QID.fullmatch(q) or q in seen:
            raise ValueError("invalid or duplicate target")
        seen.add(q)
        action=row["action"]
        actions[action]+=1
        prior=row["priorStatus"]
        refs=row["references"]
        if (not refs or len(refs)!=row["occurrences"] or
            any(x["rank"] not in ("preferred","normal","deprecated") for x in refs)):
            raise ValueError("invalid target references")
        nondeprecated=any(x["rank"]!="deprecated" for x in refs)
        expected=("reuse-existing" if prior=="response-present-unverified" else
                  "known-exception-hold" if prior in ("identity-mismatch","missing","unresolved") else
                  "new-request-candidate" if prior=="not-requested" and nondeprecated else
                  "deprecated-only-hold" if prior=="not-requested" else None)
        if action!=expected or expected is None:
            raise ValueError("target action mismatch")
        if action=="new-request-candidate":
            qids.append(q)
    batches=pilot.plan_batches(qids)
    if (len(rows)!=e["distinctTargets"] or dict(actions)!=e["targetActionCounts"] or
        len(qids)!=e["newRequestQids"] or len(batches)!=e["newRequestBatches"] or
        batches!=plan["newRequestBatches"]):
        raise ValueError("request plan differs from evidence")
    return batches


def read_plan(src,e):
    pp=stage.read_regular(src,"target-plan.json")
    rp=stage.read_regular(src,"target-plan-report.json")
    if pp.stat().st_size!=e["planBytes"] or stage.file_hash(pp)!=e["planSha256"]:
        raise ValueError("fixed plan mismatch")
    report=catalogue.read_json(rp)
    if any(report.get(k)!=v for k,v in e.items() if k!="evidenceBasis"):
        raise ValueError("plan report mismatch")
    return validate_plan(catalogue.read_json(pp),e),stage.file_hash(rp)


def run_checkpoints(out,batches,fetch,limit,ua,fetch_batch=pilot.fetch_batch,sleep=time.sleep):
    completed=catalogue.load_checkpoints(out,batches)
    if fetch:
        remaining=min(limit,len(batches)-len(completed))
        if shutil.disk_usage(out).free<remaining*pilot.MAX_BYTES+1024**3:
            raise ValueError("insufficient storage for worst-case response sizes")
        for i in range(len(completed)+1,len(completed)+remaining+1):
            print(f"[direct targets {i}/{len(batches)}]",file=sys.stderr,flush=True)
            sleep(5)
            raw,_,_,attempts=fetch_batch(batches[i-1],ua)
            receipt=catalogue.batch_record(i,raw,batches[i-1],pilot.utc(),attempts)
            catalogue.checkpoint(out,i,raw,receipt)
            completed[i]=receipt
    if catalogue.load_checkpoints(out,batches)!=completed:
        raise ValueError("checkpoint changed")
    return completed


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("plan_dir",type=Path)
    p.add_argument("output_dir",type=Path)
    p.add_argument("--fetch",action="store_true")
    p.add_argument("--max-new-batches",type=int,default=2)
    args=p.parse_args()
    if not args.plan_dir.is_absolute() or not args.output_dir.is_absolute():
        raise ValueError("absolute paths required")
    repo=Path(__file__).resolve().parents[2]
    src=args.plan_dir.resolve(strict=True)
    out=args.output_dir.parent.resolve(strict=True)/args.output_dir.name
    for x,y in ((repo,src),(repo,out),(src,out)):
        stage.separate(x,y)
    if out.is_symlink() or (out.exists() and not out.is_dir()):
        raise ValueError("invalid output directory")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    e=catalogue.read_json(repo/"experiments/phase5-geodata/target-plan-evidence-2026-12-11.json")
    if not 1<=args.max_new_batches<=e["newRequestBatches"]:
        raise ValueError("invalid maximum new batches")
    stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    batches,report_sha=read_plan(src,e)
    ua=os.environ.get("KEIHAN_WIKIDATA_USER_AGENT","")
    if args.fetch and (not ua.startswith("KeihanTagLab/") or not ua.isascii()
        or any(ord(c)<32 or ord(c)>126 for c in ua) or not re.search(r"\([^()]+\)",ua)):
        raise ValueError("set KEIHAN_WIKIDATA_USER_AGENT")
    if shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("1 GiB free required")
    out.mkdir(mode=0o700,exist_ok=True)
    fd=os.open(out/".lock",os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW,0o600)
    start=time.monotonic()
    with os.fdopen(fd,"r+") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        manifest=dict(schema="phase5-wikidata-direct-target-manifest-v1",
            planSha256=e["planSha256"],planReportSha256=report_sha,attributeSha256=e["attributeSha256"],
            sourceManifestSha256=e["manifestSha256"],batches=batches,endpoint=pilot.ENDPOINT,
            license="CC0-1.0",missionEligible=False)
        mp=out/"manifest.json"
        if mp.exists() or mp.is_symlink():
            if catalogue.read_json(stage.read_regular(out,"manifest.json"))!=manifest:
                raise ValueError("resume manifest mismatch")
        else:
            if any(x.name!=".lock" for x in out.iterdir()):
                raise ValueError("new output must be empty")
            pilot.write_json(mp,manifest)
        manifest_sha=stage.file_hash(mp)
        completed=run_checkpoints(out,batches,args.fetch,args.max_new_batches,ua)
        if read_plan(src,e)!=(batches,report_sha) or stage.file_hash(mp)!=manifest_sha:
            raise ValueError("plan or manifest changed")
        summary=catalogue.summarize(completed,batches)
        summary["status"]="target-responses-complete" if len(completed)==len(batches) else "partial"
        result=dict(schema="phase5-wikidata-direct-target-report-v1",head=head,
            manifestSha256=manifest_sha,planSha256=e["planSha256"],planReportSha256=report_sha,
            license="CC0-1.0",**summary,elapsedThisRunSeconds=round(time.monotonic()-start,3),
            limitations=["direct target requests only; no recursive expansion or redirect resolution",
                         "complete means all requests classified, not verified entities or semantics",
                         "responses retrieved at different times; no OSM matching or mission eligibility"])
        with tempfile.NamedTemporaryFile(mode="w",encoding="utf-8",prefix="target-fetch-report-",
                                         suffix=".json",dir=out,delete=False) as f:
            json.dump(result,f,ensure_ascii=False,indent=2)
            f.write("\n")
            print("report: "+f.name,file=sys.stderr)
        print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
