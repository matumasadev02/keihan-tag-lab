"""Serial fixed-input rebuild of the distributed search DBs, not a chained rebuild."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import time

BASE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("geo",BASE/"geodata-inspect.py")
geo=importlib.util.module_from_spec(spec)
spec.loader.exec_module(geo)
stage=geo.stage

def ident(s):
    return '"'+s.replace('"','""')+'"'

def signature(path):
    with sqlite3.connect(path.as_uri()+"?mode=ro",uri=True) as db:
        db.execute("PRAGMA query_only=ON")
        if db.execute("PRAGMA integrity_check").fetchall()!=[("ok",)] or db.execute("PRAGMA foreign_key_check").fetchall():
            raise ValueError("DB integrity or foreign key failure")
        tables={}
        # Virtual table contents are compared; their physical shadow pages are not.
        for schema,name,kind,ncol,wr,strict in sorted(db.execute("PRAGMA table_list")):
            if schema!="main" or name.startswith("sqlite_") or kind not in ("table","virtual"):
                continue
            cols=[x[1] for x in db.execute("PRAGMA table_info("+ident(name)+")")]
            h=hashlib.sha256(); count=0
            sql="SELECT * FROM "+ident(name)
            if name=="metadata" and len(cols)==2:
                sql+=" WHERE "+ident(cols[0])+" != 'head'"
            sql+=" ORDER BY "+",".join(ident(c) for c in cols)
            for row in db.execute(sql):
                h.update(json.dumps(row,ensure_ascii=False,separators=(",",":"),allow_nan=False,
                    default=lambda b:{"blobHex":b.hex()}).encode()+b"\n")
                count+=1
            ddl=db.execute("SELECT sql FROM sqlite_master WHERE name=? AND type='table'",(name,)).fetchone()[0]
            tables[name]=dict(columns=cols,ddl=ddl,rows=count,sha256=h.hexdigest())
        # Compare explicit indexes and triggers too, independently of page layout.
        objects=db.execute("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE type IN ('index','trigger','view') AND sql IS NOT NULL ORDER BY type,name").fetchall()
        return dict(tables=tables,objects=objects)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("root",type=Path)
    p.add_argument("validation",type=Path)
    p.add_argument("output",type=Path)
    a=p.parse_args()
    for x in (a.root,a.validation):
        if not x.is_absolute() or x.resolve(strict=True)!=x or not x.is_dir():
            raise ValueError("absolute fixed roots")
    out=a.output
    if not out.is_absolute() or out.parent.resolve(strict=True)!=out.parent or out.exists() or out.is_symlink():
        raise ValueError("new absolute output")
    for x in (a.root,a.validation,geo.REPO): stage.separate(x,out)
    if stage.run_git(geo.REPO,"status","--porcelain"): raise ValueError("clean checkout")
    head=stage.run_git(geo.REPO,"rev-parse","HEAD")
    seen={}
    def locate(name,digest):
        key=(name,digest)
        if key not in seen:
            hits=[]
            for root in (a.root,a.validation):
                for v in sorted(root.rglob(name)):
                    if v.is_file() and v.resolve()==v and stage.file_hash(v)==digest:
                        hits.append(v)
            if not hits: raise ValueError("missing fixed input: "+name)
            seen[key]=hits[0]
        return seen[key]
    ev=geo.evidence
    st=ev("staging"); node=ev("node-search"); area=ev("area"); ident_ev=ev("identity-indexed")
    road=ev("road-variants"); contact=ev("entrance-contact")
    entrance=json.loads((BASE/"entrance-route-comparison-evidence-2026-12-12.json").read_text())
    st_dir=locate("staging.sqlite",st["sqliteSha256"]).parent
    extract=locate("report.json",st["extractionReportSha256"]).parent
    attr=locate("attribute-candidates.jsonl",ident_ev["attributeSha256"]).parent
    roads=locate("road-variants-report.json",road["reportSha256"]).parent
    contacts=locate("entrance-contact-report.json",contact["reportSha256"]).parent
    stages=[
        ("staging","stage-osm.py",[extract],[("staging.sqlite",st["sqliteSha256"])]),
        ("points","node-search.py",[st_dir],[("node-search.sqlite",node["sqliteSha256"])]),
        ("areas","poi-area-db.py",[st_dir],[("poi-area.sqlite",area["sqliteSha256"])]),
        ("identity","poi-identity-links.py",[st_dir,attr],[("poi-identity-links.sqlite",ident_ev["sqliteSha256"])]),
        ("roads","foot-road-variants.py",[st_dir],[(k+".sqlite",v["sqliteSha256"]) for k,v in road["variants"].items()]),
        ("entrances","foot-entrance-variants.py",[st_dir,roads,contacts],[(k+".sqlite",v["sqliteSha256"]) for k,v in entrance["graphs"].items()])]
    for _,_,_,outputs in stages:
        for name,digest in outputs: locate(name,digest)
    out.mkdir(mode=0o700)
    records=[]; start=time.perf_counter()
    for label,script,inputs,outputs in stages:
        dest=out/label
        with (out/(label+".log")).open("x") as log:
            t=time.perf_counter()
            cp=subprocess.run(["/usr/bin/time","-f","%e %M","-o",str(out/(label+".time")),
                sys.executable,"-B",str(BASE/script),*map(str,inputs),str(dest)],stdout=log,stderr=log)
            elapsed=time.perf_counter()-t
        record=dict(stage=label,script=script,elapsedSeconds=elapsed,exitCode=cp.returncode,databases=[])
        records.append(record)
        if cp.returncode!=0: break
        elapsed_gnu,rss=(out/(label+".time")).read_text().split()
        record.update(gnuSeconds=float(elapsed_gnu),peakProcessRssKiB=int(rss))
    build_seconds=time.perf_counter()-start
    validation_start=time.perf_counter()
    for record,(_,_,_,outputs) in zip(records,stages):
        if record["exitCode"]!=0: continue
        for name,digest in outputs:
            new=out/record["stage"]/name
            old=locate(name,digest)
            sig_old=signature(old); sig_new=signature(new)
            record["databases"].append(dict(name=name,originalSha256=digest,rebuiltSha256=stage.file_hash(new),
                bytes=new.stat().st_size,logicalEqual=sig_old==sig_new,
                originalSignature=sig_old,rebuiltSignature=sig_new))
    for (_,digest),path in seen.items():
        if stage.file_hash(path)!=digest: raise ValueError("fixed file changed")
    if stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("checkout changed")
    complete=len(records)==len(stages) and all(r["exitCode"]==0 for r in records)
    logical=complete and all(d["logicalEqual"] for r in records for d in r["databases"])
    rss=max((r.get("peakProcessRssKiB",0) for r in records),default=0)
    result=dict(schema="phase5-f-fixed-input-rebuild-v1",head=head,stages=records,completed=complete,
        logicalEqual=logical,buildSeconds=build_seconds,validationSeconds=time.perf_counter()-validation_start,
        peakProcessRssKiB=rss,outputDbBytes=sum(d["bytes"] for r in records for d in r["databases"]),
        perProcessThresholdMet=complete and build_seconds<=1800 and rss<=2097152,
        missionEligible=False,limitations=["six serial builders each use original fixed upstream inputs; not a chained regeneration",
            "GNU time maximum per process, not concurrent aggregate RSS; audit time separate",
            "logical comparison excludes only metadata head and internal SQLite shadow pages; physical hashes retained",
            "raw OSM extraction, attribute reconstruction and full chained build not timed; no F7 exit assertion"])
    with (out/"rebuild-summary.json").open("x") as f: json.dump(result,f,ensure_ascii=False,indent=2)
    print(json.dumps({k:v for k,v in result.items() if k!="stages"},indent=2))
    if not logical: raise SystemExit(1)
if __name__=="__main__":
    main()
