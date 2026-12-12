"""Compare B2/B3 against entrance variants on the previously frozen exact endpoints."""
import argparse
from contextlib import ExitStack
import importlib.util
import json
import math
from pathlib import Path
import time

BASE=Path(__file__).resolve().parent
def load(name):
    spec=importlib.util.spec_from_file_location(name,BASE/(name+".py"))
    m=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m
geo=load("geodata-inspect")
routing=load("foot-bounded-route")
EVIDENCE=BASE/"entrance-route-comparison-evidence-2026-12-12.json"
VARIANTS=("B2","B3")
STATIONS=("jr_kyoto","jr_takatsuki","jr_osaka")

def frozen_pairs(report):
    grouped={v:{} for v in VARIANTS}
    seen=set()
    for c in report["cases"]:
        v,sid=c["variant"],c["stationId"]
        if v not in grouped or sid not in STATIONS or (v,sid) in seen or c["missionEligible"] is not False:
            raise ValueError("invalid baseline case")
        seen.add((v,sid))
        if c["startHint"] is None:
            if c["goals"]:
                raise ValueError("missing start")
            continue
        start=c["startHint"]["startNodeId"]
        for g in c["goals"]:
            end=g["goalNodeId"]
            if (g["osmType"]!="node" or g["osmId"]!=end or g["missionEligible"] is not False
                or type(start) is not int or type(end) is not int or min(start,end)<=0 or start==end):
                raise ValueError("invalid exact endpoint")
            k=(sid,start,end)
            if k in grouped[v]:
                raise ValueError("duplicate pair")
            grouped[v][k]=g["route"]
    if seen!={(v,s) for v in VARIANTS for s in STATIONS} or set(grouped["B2"])!=set(grouped["B3"]):
        raise ValueError("unpaired baseline")
    return grouped

def compare(old,new):
    os,ns=old["status"],new["status"]
    a=old.get("distanceM") if os=="research-path-found" else None
    b=new.get("distanceM") if ns=="research-path-found" else None
    if a is not None and b is not None:
        delta=b-a
        if delta>1e-6:
            raise ValueError("retained topology cannot lengthen found shortest path")
        return dict(comparison="shorter" if delta< -1e-6 else "unchanged",distanceDeltaM=delta)
    return dict(comparison="newly-reached" if b is not None else "lost-research-result" if a is not None else "neither-reached",distanceDeltaM=None)

def checked(path,sha,size):
    if path.is_symlink() or not path.is_file() or path.stat().st_size!=size or geo.stage.file_hash(path)!=sha:
        raise ValueError("fixed report mismatch: "+path.name)
    return json.loads(path.read_text(encoding="utf-8"))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("validation_dir",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    a=p.parse_args()
    if not all(x.is_absolute() for x in (a.validation_dir,a.output,a.root)):
        raise ValueError("absolute paths required")
    root=a.root.resolve(strict=True)
    src=a.validation_dir.resolve(strict=True)
    out=a.output.parent.resolve(strict=True)/a.output.name
    for x,y in ((root,src),(root,out),(src,out),(geo.REPO,out),(geo.REPO,src),(geo.REPO,root)):
        geo.stage.separate(x,y)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    e=json.loads(EVIDENCE.read_text(encoding="utf-8"))
    geo.stage.run_git(geo.REPO,"merge-base","--is-ancestor",e["head"],head)
    ep=src/"entrance-variants"/"entrance-variants-report.json"
    rp=src/"routes.json"
    entrance=checked(ep,e["entranceReportSha256"],e["entranceReportBytes"])
    baseline=checked(rp,e["routeReportSha256"],e["routeReportBytes"])
    road=geo.evidence("road-variants")
    contact=geo.evidence("entrance-contact")
    if (any(x["head"]!=e["head"] or x["missionEligible"] is not False for x in (entrance,baseline)) or
        entrance["baselineReportSha256"]!=road["reportSha256"] or entrance["contactReportSha256"]!=contact["reportSha256"] or
        entrance["stagingSha256"]!=road["stagingSha256"] or baseline["stagingSha256"]!=road["stagingSha256"] or
        baseline["graphSha256"]!=contact["variantSha256"] or baseline["contactSha256"]!=contact["outputSha256"] or
        baseline["maxDistanceM"]!=routing.MAX_DISTANCE_M or baseline["maxVisitedVertices"]!=routing.MAX_VISITS or
        baseline["assumedWalkMps"]!=routing.WALK_MPS):
        raise ValueError("evidence chain mismatch")
    pairs=frozen_pairs(baseline)
    if len(pairs["B2"])!=e["pairs"]:
        raise ValueError("pair count mismatch")
    records=[]
    with ExitStack() as stack:
        staging=stack.enter_context(geo.read_db(geo.locate(root,"staging.sqlite",road["stagingSha256"]),road["stagingSha256"]))
        ways,nodes,nested=routing.restriction_members(staging)
        if (len(ways),len(nodes),len(nested))!=(baseline["excludedRestrictionWays"],baseline["excludedRestrictionNodes"],baseline["nestedRestrictionIds"]):
            raise ValueError("restriction counts mismatch")
        for v in VARIANTS:
            ev=e["graphs"][v+"E"]
            if any(entrance["variants"][v+"E"][k]!=val for k,val in ev.items()):
                raise ValueError("entrance graph evidence mismatch")
            path=src/"entrance-variants"/(v+"E.sqlite")
            if path.is_symlink() or path.stat().st_size!=ev["sqliteBytes"]:
                raise ValueError("fixed graph size mismatch")
            db=stack.enter_context(geo.read_db(path,ev["sqliteSha256"]))
            for (sid,start,end),old in sorted(pairs[v].items()):
                t=time.perf_counter()
                new=dict(status="nested-restriction-unsupported",visited=0) if nested else routing.route(db,start,end,ways,nodes)
                records.append(dict(stationId=sid,startNodeId=start,goalNodeId=end,baselineVariant=v,variant=v+"E",
                    baselineStatus=old["status"],baselineDistanceM=old.get("distanceM"),route=new,
                    elapsedSeconds=time.perf_counter()-t,**compare(old,new),missionEligible=False))
    checked(ep,e["entranceReportSha256"],e["entranceReportBytes"])
    checked(rp,e["routeReportSha256"],e["routeReportBytes"])
    if geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("checkout changed")
    result=dict(schema="phase5-entrance-fixed-route-comparison-v1",head=head,
        inputEvidence=e,caseCount=len(records),cases=records,missionEligible=False,status="diagnostics-only",
        limitations=["same previously selected adjacent graph nodes; no station ownership assumed",
                     "no snapping or endpoint replacement; bound-exceeded may differ with graph size",
                     "no permission, real travel time or formal adoption"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(dict(caseCount=len(records),status=result["status"],missionEligible=False)))

if __name__=="__main__":
    main()
