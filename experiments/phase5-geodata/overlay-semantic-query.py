"""Compare baseline semantic search with fixed, separate area overlay."""
import argparse
from contextlib import ExitStack
import hashlib
import importlib.util
import itertools
import json
import math
from pathlib import Path
import time

BASE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("semantic",BASE/"geodata-semantic-query.py")
semantic=importlib.util.module_from_spec(spec)
spec.loader.exec_module(semantic)
geo=semantic.geo
OVERLAY_SHA="8cf4ae67e449d5db3d676c4d7be3459b42a69e4a81293268133590326e1b23ab"
OVERLAY_HEAD="affa6c44a540aa38b25bf12dc0275075f5c9b422"


def extract(report):
    seen=set()
    rows=[]
    for row in report["rows"]:
        n=row["osmId"]
        if (row["osmType"]!="way" or type(n) is not int or n<=0 or n in seen
            or row["missionEligible"] is not False or row["routeStatus"]!="unknown-connection"
            or row["distanceM"] is not None):
            raise ValueError("invalid fixed overlay row")
        seen.add(n)
        if row["status"]!="research-area-overlay":
            continue
        b=row["geometry"]["bbox"]
        if (len(b)!=4 or any(type(v) not in (float,int) or not math.isfinite(v) for v in b)
            or not (-180<=b[0]<=b[2]<=180 and -90<=b[1]<=b[3]<=90)):
            raise ValueError("invalid bbox")
        rows.append(("w",n,row["tags"],dict(bbox=b)))
    return rows


def compare(factory,overlay,attrs,states,adj,query):
    ids={(k,n) for k,n,_,_ in overlay}
    if len(ids)!=len(overlay):
        raise ValueError("duplicate overlay")
    def baseline():
        for row in factory():
            if row[:2] in ids:
                raise ValueError("overlay overlaps baseline")
            yield row
    t=time.perf_counter()
    before=semantic.search(baseline(),attrs,states,adj,query)
    base_time=time.perf_counter()-t
    t=time.perf_counter()
    after=semantic.search(itertools.chain(baseline(),overlay),attrs,states,adj,query)
    overlay_time=time.perf_counter()-t
    delta=semantic.search(overlay,attrs,states,adj,query)
    for k in before["statusCounts"]:
        if after["statusCounts"][k]!=before["statusCounts"][k]+delta["statusCounts"][k]:
            raise ValueError("status count mismatch")
    if after["scanned"]!=before["scanned"]+len(overlay) or after["totalMatches"]!=before["totalMatches"]+delta["totalMatches"]:
        raise ValueError("match count mismatch")
    for result in (after,delta):
        for row in result["results"]:
            if row["osmType"]=="way" and ("w",row["osmId"]) in ids:
                row["candidateSource"]="fixed-area-overlay"
                row["routeStatus"]="unknown-connection"
    return dict(baseline=before,expanded=after,overlayOnly=delta,
                addedMatches=delta["totalMatches"],baselineSeconds=base_time,expandedSeconds=overlay_time)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    p.add_argument("--overlay",type=Path,required=True)
    p.add_argument("--snapshot",action="store_true")
    p.add_argument("--query",type=Path)
    a=p.parse_args()
    if a.snapshot==bool(a.query):
        p.error("choose exactly one of --snapshot or --query")
    if not a.overlay.is_absolute() or a.overlay.is_symlink() or a.overlay.stat().st_size!=95428 or geo.stage.file_hash(a.overlay)!=OVERLAY_SHA:
        raise ValueError("fixed overlay mismatch")
    report=json.loads(a.overlay.read_text(encoding="utf-8"))
    fixed=dict(semantic.snapshot(),overlay=OVERLAY_SHA)
    if (report["schema"]!="phase5-bounded-area-overlay-v1" or report["head"]!=OVERLAY_HEAD
        or report["baselineAreaSha256"]!=fixed["areas"] or report["missionEligible"] is not False
        or report["auditSha256"]!="c7ec79e14db043deee3d186fac2d6cfb7eeae8afc24488f12a697274d13184a1"
        or report["stagingSha256"]!=geo.evidence("area")["stagingSha256"]
        or report["boundarySha256"]!=geo.evidence("area")["boundarySha256"]):
        raise ValueError("overlay evidence mismatch")
    overlay=extract(report)
    if len(report["rows"])!=102 or len(overlay)!=56:
        raise ValueError("fixed counts mismatch")
    sid=hashlib.sha256(json.dumps(fixed,sort_keys=True,separators=(",",":")).encode()).hexdigest()
    if a.snapshot:
        print(json.dumps(dict(snapshotId=sid,inputSha256=fixed),indent=2))
        return
    q=json.loads(a.query.read_text(encoding="utf-8"))
    semantic.validate(q)
    if q["snapshotId"]!=sid:
        raise ValueError("snapshot mismatch")
    root=a.root.resolve(strict=True)
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    geo.stage.run_git(geo.REPO,"merge-base","--is-ancestor",OVERLAY_HEAD,head)
    if geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("clean checkout required")
    attrs,states,adj=geo.attributes(root)
    with ExitStack() as stack:
        points=stack.enter_context(geo.read_db(geo.locate(root,"node-search.sqlite",fixed["points"]),fixed["points"]))
        areas=stack.enter_context(geo.read_db(geo.locate(root,"poi-area.sqlite",fixed["areas"]),fixed["areas"]))
        for k,n,_,_ in overlay:
            if areas.execute("SELECT 1 FROM area_candidate WHERE kind=? AND osm_id=?",(k,n)).fetchone():
                raise ValueError("overlay duplicates baseline DB")
        result=compare(lambda:geo.all_candidates(points,areas),overlay,attrs,states,adj,q)
    for name,key in (("attribute-candidates.jsonl","initialAttributes"),("target-attribute-candidates.jsonl","additionalAttributes")):
        geo.locate(root,name,fixed[key])
    if geo.stage.file_hash(a.overlay)!=OVERLAY_SHA or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    print(json.dumps(dict(schema="phase5-overlay-semantic-query-v1",head=head,snapshotId=sid,inputSha256=fixed,
        status="research-only",missionEligible=False,**result,limitations=["fixed 56 areas only; no original database mutation",
        "distinct typed identities, no physical-object deduplication", "all-area semantic query; bbox not a route endpoint",
        "elapsed search comparison only, not a repeated performance benchmark"]),ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
