"""Continue the fixed 109-batch catalogue after the reviewed 100-QID pilot.

Network is opt-in. Completed batches are immutable local checkpoints.
No semantic verification, OSM integration or mission eligibility.
"""
import argparse
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import sys
import tempfile
import time

spec = importlib.util.spec_from_file_location("pilot", Path(__file__).with_name("wikidata-pilot.py"))
pilot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pilot)
stage = pilot.stage


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def batch_record(number, raw, qids, retrieved_at, attempts):
    rows, extra = pilot.classify(qids,json.loads(raw))
    counts = {}
    for row in rows:
        counts[row["status"]] = counts.get(row["status"],0)+1
    if len(raw)>pilot.MAX_BYTES or type(attempts) is not int or not 1<=attempts<=pilot.MAX_ATTEMPTS:
        raise ValueError("invalid batch size or attempt count")
    if not isinstance(retrieved_at,str) or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ",retrieved_at):
        raise ValueError("invalid retrieval time")
    return dict(batch=number,file=f"batch-{number:03}.json",bytes=len(raw),
                sha256=pilot.hashlib.sha256(raw).hexdigest(),retrievedAt=retrieved_at,
                attempts=attempts,counts=counts,entities=rows,extraEntityKeys=extra)


def verify_batch(raw, record, number, qids):
    expected = batch_record(number,raw,qids,record["retrievedAt"],record["attempts"])
    if record!=expected:
        raise ValueError("batch receipt does not match raw response and plan")
    return expected


def checkpoint(out, number, raw, receipt):
    target=out/f"batch-{number:03}"
    if target.exists() or target.is_symlink():
        raise ValueError("batch already exists")
    tmp=Path(tempfile.mkdtemp(prefix=".pending-",dir=out))
    # On interruption the unpublished directory remains for inspection;
    # no partial response is treated as a completed batch.
    with (tmp/receipt["file"]).open("xb") as f:
        f.write(raw)
        f.flush()
        os.fsync(f.fileno())
    pilot.write_json(tmp/"receipt.json",receipt)
    with (tmp/"receipt.json").open("rb") as f:
        os.fsync(f.fileno())
    fd=os.open(tmp,os.O_RDONLY|os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    tmp.rename(target)
    fd=os.open(out,os.O_RDONLY|os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def load_checkpoints(out,batches):
    completed={}
    for path in sorted(out.glob("batch-*")):
        if not re.fullmatch(r"batch-[0-9]{3}",path.name) or path.is_symlink() or not path.is_dir():
            raise ValueError("unexpected checkpoint path")
        i=int(path.name[6:])
        if not 1<=i<=len(batches):
            raise ValueError("checkpoint outside plan")
        receipt=read_json(stage.read_regular(path,"receipt.json"))
        raw=stage.read_regular(path,f"batch-{i:03}.json")
        if raw.stat().st_size>pilot.MAX_BYTES:
            raise ValueError("oversized checkpoint")
        completed[i]=verify_batch(raw.read_bytes(),receipt,i,batches[i-1])
    if set(completed)!=set(range(1,len(completed)+1)):
        raise ValueError("noncontiguous checkpoints")
    return completed


def import_pilot(pilot_dir,batches,expected,search_evidence):
    planpath=stage.read_regular(pilot_dir,"plan.json")
    reportpath=stage.read_regular(pilot_dir,"pilot-report.json")
    if stage.file_hash(planpath)!=expected["planSha256"]:
        raise ValueError("pilot plan differs from recorded plan")
    plan=read_json(planpath)
    report=read_json(reportpath)
    if (plan["schema"]!="phase5-wikidata-plan-v1" or plan["batches"]!=batches
        or plan["head"]!=expected["head"] or plan["searchSha256"]!=search_evidence["sqliteSha256"]
        or plan["searchReportSha256"]!=search_evidence["reportSha256"]
        or plan["endpoint"]!=pilot.ENDPOINT or plan["batchSize"]!=pilot.BATCH_SIZE
        or plan["missionEligible"] is not False or plan["qidCount"]!=expected["qidCount"]):
        raise ValueError("pilot plan mismatch")
    for key in ("head","searchSha256","planSha256","qidCount","plannedBatches","fetchedBatches",
                "requestedQids","status","missionEligible","elapsedSeconds"):
        if report[key]!=expected[key]:
            raise ValueError("pilot report differs from recorded summary: "+key)
    if report["schema"]!="phase5-wikidata-pilot-v1" or len(report["batches"])!=2:
        raise ValueError("expected completed two-batch pilot")
    imported=[]
    for i,record in enumerate(report["batches"],1):
        raw=stage.read_regular(pilot_dir,f"batch-{i:03}.json")
        if raw.stat().st_size>pilot.MAX_BYTES:
            raise ValueError("oversized pilot response")
        data=raw.read_bytes()
        imported.append((data,verify_batch(data,record,i,batches[i-1])))
    return imported,stage.file_hash(reportpath)


def validate_catalogue(src,evidence):
    report=stage.read_regular(src,"node-search-report.json")
    dbpath=stage.read_regular(src,"node-search.sqlite")
    if stage.file_hash(report)!=evidence["reportSha256"] or stage.file_hash(dbpath)!=evidence["sqliteSha256"]:
        raise ValueError("fixed search input mismatch")
    for suffix in ("-wal","-shm","-journal"):
        if Path(str(dbpath)+suffix).exists() or Path(str(dbpath)+suffix).is_symlink():
            raise ValueError("source database has sidecar")
    with sqlite3.connect(dbpath.as_uri()+"?mode=ro",uri=True) as db:
        db.execute("PRAGMA query_only=ON")
        rows=db.execute("SELECT qid,object_count FROM qid_candidate").fetchall()
    db.close()
    if (len(rows)!=evidence["uniqueQids"] or any(type(n) is not int or n<=0 for _,n in rows)
        or sum(n for _,n in rows)!=evidence["qidSourceObjects"]):
        raise ValueError("fixed catalogue mismatch")
    return pilot.plan_batches([q for q,_ in rows])


def summarize(completed,batches):
    counts={}
    size=0
    for row in completed.values():
        size+=row["bytes"]
        for k,n in row["counts"].items():
            counts[k]=counts.get(k,0)+n
    return dict(completedBatches=len(completed),plannedBatches=len(batches),
        requestedQids=sum(len(batches[i-1]) for i in completed),
        totalQids=sum(map(len,batches)),rawResponseBytes=size,entityStatusCounts=counts,
        status="catalogue-responses-complete" if len(completed)==len(batches) else "partial",
        missionEligible=False)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("search_dir",type=Path)
    p.add_argument("pilot_dir",type=Path)
    p.add_argument("output_dir",type=Path)
    p.add_argument("--fetch",action="store_true")
    p.add_argument("--max-new-batches",type=int,default=20)
    args=p.parse_args()
    if not 1<=args.max_new_batches<=109:
        raise ValueError("max-new-batches must be 1..109")
    repo=Path(__file__).resolve().parents[2]
    if not all(x.is_absolute() for x in (args.search_dir,args.pilot_dir,args.output_dir)):
        raise ValueError("absolute paths required")
    src=args.search_dir.resolve(strict=True)
    pd=args.pilot_dir.resolve(strict=True)
    out=args.output_dir.parent.resolve(strict=True)/args.output_dir.name
    paths=(repo,src,pd,out)
    for i,a in enumerate(paths):
        for b in paths[i+1:]:
            stage.separate(a,b)
    if out.is_symlink() or (out.exists() and not out.is_dir()):
        raise ValueError("invalid output directory")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    base=repo/"experiments/phase5-geodata"
    se=read_json(base/"node-search-evidence-2026-12-11.json")
    e=read_json(base/"pilot-restriction-evidence-2026-12-11.json")
    expected={**e["pilot"],"head":e["head"]}
    stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    batches=validate_catalogue(src,se)
    imported,report_sha=import_pilot(pd,batches,expected,se)
    ua=os.environ.get("KEIHAN_WIKIDATA_USER_AGENT","")
    if args.fetch and (not ua.startswith("KeihanTagLab/") or not ua.isascii()
        or any(ord(c)<32 or ord(c)>126 for c in ua) or not re.search(r"\([^()]+\)",ua)):
        raise ValueError("set KEIHAN_WIKIDATA_USER_AGENT")
    out.mkdir(mode=0o700,exist_ok=True)
    lockpath=out/".lock"
    fd=os.open(lockpath,os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW,0o600)
    with os.fdopen(fd,"r+") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        manifest=dict(schema="phase5-wikidata-catalogue-v1",searchSha256=se["sqliteSha256"],
            searchReportSha256=se["reportSha256"],pilotPlanSha256=expected["planSha256"],
            pilotReportSha256=report_sha,batches=batches,endpoint=pilot.ENDPOINT,
            license="CC0-1.0",missionEligible=False)
        mp=out/"manifest.json"
        if mp.exists() or mp.is_symlink():
            if read_json(stage.read_regular(out,"manifest.json"))!=manifest:
                raise ValueError("resume manifest mismatch")
        else:
            if any(x.name!=".lock" for x in out.iterdir()):
                raise ValueError("new catalogue requires empty directory")
            pilot.write_json(mp,manifest)
        completed=load_checkpoints(out,batches)
        for i,(raw,receipt) in enumerate(imported,1):
            if i in completed:
                if completed[i]!=receipt:
                    raise ValueError("imported pilot checkpoint mismatch")
            else:
                checkpoint(out,i,raw,receipt)
                completed[i]=receipt
        start=time.monotonic()
        if args.fetch:
            remaining=min(args.max_new_batches,len(batches)-len(completed))
            if shutil.disk_usage(out).free < remaining*pilot.MAX_BYTES+1024**3:
                raise ValueError("insufficient storage for worst-case response sizes")
            for i in range(len(completed)+1,len(completed)+1+remaining):
                print(f"[catalogue {i}/{len(batches)}]",file=sys.stderr,flush=True)
                # Also wait before the first request of a resumed invocation.
                time.sleep(5)
                raw,_,_,attempts=pilot.fetch_batch(batches[i-1],ua)
                receipt=batch_record(i,raw,batches[i-1],pilot.utc(),attempts)
                checkpoint(out,i,raw,receipt)
                completed[i]=receipt
        if validate_catalogue(src,se)!=batches:
            raise ValueError("source changed")
        verified=load_checkpoints(out,batches)
        if verified!=completed:
            raise ValueError("checkpoint changed")
        result=dict(schema="phase5-wikidata-catalogue-report-v1",head=head,
            manifestSha256=stage.file_hash(mp),**summarize(verified,batches),
            elapsedThisRunSeconds=round(time.monotonic()-start,3),
            limitations=["responses fetched at different times; not one Wikidata snapshot",
                         "complete means all requests classified, not all QIDs found",
                         "no semantic verification, POI matching or mission eligibility"])
        # Unique report per invocation; checkpoints, not reports, determine resume.
        with tempfile.NamedTemporaryFile(mode="w",encoding="utf-8",prefix="catalogue-report-",suffix=".json",dir=out,delete=False) as f:
            json.dump(result,f,ensure_ascii=False,indent=2)
            f.write("\n")
            print("report: "+f.name,file=sys.stderr)
        print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
