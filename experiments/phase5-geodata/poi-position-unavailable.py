"""Explain unavailable position hints without changing geometry or identity."""
from collections import Counter
import importlib.util
import json
from pathlib import Path
import shutil
import sqlite3
import sys
import time

spec=importlib.util.spec_from_file_location("position",Path(__file__).with_name("poi-position-audit.py"))
position=importlib.util.module_from_spec(spec)
spec.loader.exec_module(position)
stage=position.stage


def reason(src,areas,kind,oid):
    if kind=="n":
        row=src.execute("SELECT inside_boundary FROM node WHERE id=?",(oid,)).fetchone()
        if row is None:
            return dict(status="node-missing")
        if not row[0]:
            return dict(status="node-outside")
        if position.coord.coordinates(src,[oid]) is None:
            return dict(status="node-coordinate-unavailable")
        return dict(status="position-present")
    if kind not in ("w","r"):
        raise ValueError("unexpected OSM kind")
    cl=areas.execute("SELECT geometry_status,semantic_status,export_status FROM classification WHERE kind=? AND osm_id=?",(kind,oid)).fetchone()
    a=areas.execute("SELECT boundary_status FROM area_candidate WHERE kind=? AND osm_id=?",(kind,oid)).fetchone()
    if cl is None:
        if a is not None:
            raise ValueError("area without classification")
        return dict(status="area-not-classified")
    result=dict(geometryStatus=cl[0],semanticStatus=cl[1],exportStatus=cl[2])
    if a is None:
        if cl[2]=="candidate-stored":
            raise ValueError("stored area missing")
        return dict(status=cl[2],**result)
    if cl[2]!="candidate-stored":
        raise ValueError("unexpected stored area")
    return dict(status="position-present" if a[0]=="bbox-contained" else "area-"+a[0],**result)


def analyse(src,areas,pairs):
    seen={}
    endpoints=Counter()
    kinds=Counter()
    pair_counts=Counter()
    output=[]
    for row in pairs:
        if row["missionEligible"] is not False:
            raise ValueError("unexpected eligibility")
        if row["status"]!="position-unavailable":
            continue
        details=[]
        for label in ("a","b"):
            p=row[label]
            key=(p["kind"],p["osmId"])
            if key not in seen:
                seen[key]=reason(src,areas,*key)
            result=seen[key]
            endpoints[result["status"]]+=1
            kinds[p["kind"]+":"+result["status"]]+=1
            details.append({**p,**result})
        absent=sum(x["status"]!="position-present" for x in details)
        if absent==0:
            raise ValueError("unavailable pair has two available endpoints")
        pair_counts["one-unavailable" if absent==1 else "both-unavailable"]+=1
        output.append(dict(pair=row,endpointReasons=details,missionEligible=False))
    return output,dict(unavailablePairs=len(output),pairStatusCounts=dict(pair_counts),
        endpointOccurrenceCounts=dict(endpoints),kindEndpointOccurrenceCounts=dict(kinds),
        distinctTypedEndpointCounts=dict(Counter(v["status"] for v in seen.values())))


def main():
    if len(sys.argv)!=5:
        raise SystemExit("usage: python3 -B poi-position-unavailable.py ABS_STAGE_DIR ABS_AREA_DIR ABS_POSITION_DIR NEW_ABS_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b,c,d=map(Path,sys.argv[1:])
    if not all(p.is_absolute() for p in (a,b,c,d)):
        raise ValueError("absolute paths required")
    a,b,c=(p.resolve(strict=True) for p in (a,b,c))
    out=d.parent.resolve(strict=True)/d.name
    paths=(repo,a,b,c,out)
    for i,x in enumerate(paths):
        for y in paths[i+1:]:
            stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("new output directory and 1 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    base=repo/"experiments/phase5-geodata"
    e=json.loads((base/"position-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    ae=json.loads((base/"area-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    sp=stage.read_regular(a,"staging.sqlite")
    sr=stage.read_regular(a,"staging-report.json")
    ap=stage.read_regular(b,"poi-area.sqlite")
    ar=stage.read_regular(b,"area-report.json")
    pp=stage.read_regular(c,"position-hints.jsonl")
    pr=stage.read_regular(c,"position-report.json")
    def verify():
        for p,h in ((sp,e["stagingSha256"]),(sr,ae["stagingReportSha256"]),(ap,e["areaSha256"]),
                    (ar,e["areaReportSha256"]),(pp,e["outputSha256"]),(pr,e["reportSha256"])):
            if stage.file_hash(p)!=h:
                raise ValueError("fixed input mismatch")
        for p in (sp,ap):
            for suffix in ("-wal","-shm","-journal"):
                side=Path(str(p)+suffix)
                if side.exists() or side.is_symlink():
                    raise ValueError("source sidecar")
    verify()
    with pp.open(encoding="utf-8") as f:
        pairs=[json.loads(line) for line in f]
    counts={r:dict(Counter(p["status"] for p in pairs if p["reason"]==r)) for r in e["statusCounts"]}
    if len(pairs)!=e["pairs"] or counts!=e["statusCounts"]:
        raise ValueError("pair totals mismatch")
    db=sqlite3.connect(sp.as_uri()+"?mode=ro",uri=True)
    areas=sqlite3.connect(ap.as_uri()+"?mode=ro",uri=True)
    try:
        for x in (db,areas):
            x.execute("PRAGMA query_only=ON")
        rows,metrics=analyse(db,areas,pairs)
        if metrics["unavailablePairs"]!=sum(x.get("position-unavailable",0) for x in counts.values()):
            raise ValueError("unavailable count mismatch")
    finally:
        db.close()
        areas.close()
    verify()
    out.mkdir(mode=0o700)
    output=out/"unavailable-position-hints.jsonl"
    with output.open("x",encoding="utf-8") as f:
        for row in rows:
            f.write(stage.compact(row)+"\n")
    result=dict(schema="phase5-position-unavailable-v1",head=head,stagingSha256=e["stagingSha256"],
        areaSha256=e["areaSha256"],positionSha256=e["outputSha256"],positionReportSha256=e["reportSha256"],
        license="ODbL-1.0",attribution=e["attribution"],status="diagnostics-only",missionEligible=False,
        **metrics,outputSha256=stage.file_hash(output),outputBytes=output.stat().st_size,
        elapsedSeconds=round(time.monotonic()-start,3),
        limitations=["classifies the existing unavailable pairs only; no new geometry or general proximity search",
                     "endpoint occurrences include repeated typed IDs; distinct counts reported separately",
                     "classification reason is not proof of invalid real-world geometry or identity",
                     "no deduplication, traversal, permission or mission eligibility"])
    with (out/"unavailable-report.json").open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
