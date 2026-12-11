"""Position evidence for typed POI identity hints; never deduplicate."""
from collections import Counter
import importlib.util
from itertools import combinations
import json
from pathlib import Path
import resource
import shutil
import sqlite3
import sys
import time

def load(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+".py"))
    mod=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

area=load("poi-area-db")
search=load("node-search")
stage=area.stage
coord=area.coord
MAX_PAIRS=100000


def geometry(src,polygons,kind,oid):
    if kind=="n":
        row=src.execute("SELECT inside_boundary FROM node WHERE id=?",(oid,)).fetchone()
        points=coord.coordinates(src,[oid])
        if row is None or not row[0] or points is None:
            return None
        return ("point",points[0])
    if kind not in ("w","r"):
        raise ValueError("unsupported OSM kind")
    row=polygons.execute("SELECT polygon_json,boundary_status FROM area_candidate WHERE kind=? AND osm_id=?",(kind,oid)).fetchone()
    if row is None or row[1]!="bbox-contained":
        return None
    return ("area",json.loads(row[0]))


def point_area(p,polys,limit=coord.MAX_CHECKS):
    budget=coord.Budget(limit)
    try:
        for poly in polys:
            location=coord.locate(p,poly["outer"],budget)
            if location==0:
                return "point-on-boundary"
            if location==1:
                for hole in poly["inner"]:
                    h=coord.locate(p,hole,budget)
                    if h==0:
                        return "point-on-boundary"
                    if h==1:
                        return "point-in-hole"
                return "point-inside-area"
        return "point-outside-area"
    except coord.BudgetExceeded:
        return "comparison-budget-exhausted"


def compare(a,b):
    if a is None or b is None:
        return dict(status="position-unavailable")
    ka,x=a
    kb,y=b
    if ka==kb=="point":
        distance=search.distance_m(x[0]/1e7,x[1]/1e7,y[0]/1e7,y[1]/1e7)
        return dict(status="point-coincident" if x==y else "point-separated",distanceM=round(distance,3))
    if ka==kb=="area":
        w,e,s,n=area.bounds_of(x)
        w2,e2,s2,n2=area.bounds_of(y)
        return dict(status="area-bbox-disjoint" if e<w2 or e2<w or n<s2 or n2<s else "area-bbox-overlap")
    if ka=="area":
        x,y=y,x
    return dict(status=point_area(x,y))


def audit(src,polygons,links):
    groups=links.execute("SELECT qid,poi_count FROM qid_group WHERE poi_count>1 ORDER BY qid").fetchall()
    cache={}
    output=[]
    def emit(reason,a,b,**context):
        if len(output)>=MAX_PAIRS:
            raise ValueError("pair budget exceeded")
        for key in (a,b):
            if key not in cache:
                cache[key]=geometry(src,polygons,*key)
        result=dict(status="same-typed-id") if a==b else compare(cache[a],cache[b])
        output.append(dict(reason=reason,a=dict(kind=a[0],osmId=a[1]),b=dict(kind=b[0],osmId=b[1]),
                           **context,**result,missionEligible=False))
    for qid,count in groups:
        refs=links.execute("SELECT kind,osm_id FROM osm_qid_link WHERE qid=? AND poi_candidate=1 ORDER BY kind,osm_id",(qid,)).fetchall()
        if len(refs)!=count:
            raise ValueError("group count mismatch")
        for a,b in combinations(refs,2):
            emit("shared-qid",a,b,qid=qid)
    members=0
    for rid,ordinal,k,oid,role,hint in links.execute(
            "SELECT relation_id,ordinal,member_kind,member_id,role,identity_hint FROM poi_member_link ORDER BY relation_id,ordinal"):
        emit("direct-member",("r",rid),(k,oid),ordinal=ordinal,role=role,identityHint=hint)
        members+=1
    counts={}
    for reason in ("shared-qid","direct-member"):
        counts[reason]=dict(Counter(row["status"] for row in output if row["reason"]==reason))
    return output,dict(multiplePoiQids=len(groups),directMemberRows=members,pairs=len(output),statusCounts=counts)


def main():
    if len(sys.argv)!=5:
        raise SystemExit("usage: python3 -B poi-position-audit.py ABS_STAGE_DIR ABS_AREA_DIR ABS_LINK_DIR NEW_ABS_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b,c,d=map(Path,sys.argv[1:])
    if not all(p.is_absolute() for p in (a,b,c,d)):
        raise ValueError("absolute paths required")
    src,areas,links=(p.resolve(strict=True) for p in (a,b,c))
    out=d.parent.resolve(strict=True)/d.name
    paths=(repo,src,areas,links,out)
    for i,x in enumerate(paths):
        for y in paths[i+1:]:
            stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("new output directory and 1 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    base=repo/"experiments/phase5-geodata"
    def evidence(name):
        return json.loads((base/name).read_text(encoding="utf-8"))
    ae=evidence("area-evidence-2026-12-11.json")
    ie=evidence("identity-indexed-evidence-2026-12-11.json")
    ce=evidence("identity-comparison-evidence-2026-12-11.json")
    if any(ae[k]!=ie[k] for k in ("stagingSha256","stagingReportSha256","sourceSha256","boundarySha256")) or ie["sqliteSha256"]!=ce["candidateSha256"] or ce["status"]!="logical-rows-identical":
        raise ValueError("evidence mismatch")
    for e in (ae,ie):
        stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    sp=stage.read_regular(src,"staging.sqlite")
    sr=stage.read_regular(src,"staging-report.json")
    ap=stage.read_regular(areas,"poi-area.sqlite")
    ar=stage.read_regular(areas,"area-report.json")
    ip=stage.read_regular(links,"poi-identity-links.sqlite")
    ir=stage.read_regular(links,"identity-link-report.json")
    def verify():
        for p,sha in ((sp,ae["stagingSha256"]),(sr,ae["stagingReportSha256"]),(ap,ae["sqliteSha256"]),
                      (ip,ie["sqliteSha256"]),(ir,ce["candidateReportSha256"])):
            if stage.file_hash(p)!=sha:
                raise ValueError("fixed input mismatch")
        for p,e in ((ar,ae),(ir,ie)):
            report=json.loads(p.read_text(encoding="utf-8"))
            if any(report.get(k)!=v for k,v in e.items() if k!="evidenceBasis"):
                raise ValueError("report mismatch")
        for p in (sp,ap,ip):
            for suffix in ("-wal","-shm","-journal"):
                side=Path(str(p)+suffix)
                if side.exists() or side.is_symlink():
                    raise ValueError("input sidecar")
        return stage.file_hash(ar)
    report_sha=verify()
    dbs=[sqlite3.connect(p.as_uri()+"?mode=ro",uri=True) for p in (sp,ap,ip)]
    try:
        for db in dbs:
            db.execute("PRAGMA query_only=ON")
        rows,result=audit(*dbs)
        if result["multiplePoiQids"]!=ie["groupCounts"]["multiple-poi-candidates"] or result["directMemberRows"]!=ce["logicalRowCounts"]["poi_member_link"]:
            raise ValueError("fixed candidate count mismatch")
    finally:
        for db in dbs:
            db.close()
    if verify()!=report_sha:
        raise ValueError("input changed")
    out.mkdir(mode=0o700)
    output=out/"position-hints.jsonl"
    with output.open("x",encoding="utf-8") as f:
        for row in rows:
            f.write(stage.compact(row)+"\n")
    report=dict(schema="phase5-poi-position-audit-v1",head=head,stagingSha256=ae["stagingSha256"],
        areaSha256=ae["sqliteSha256"],areaReportSha256=report_sha,identitySha256=ie["sqliteSha256"],
        identityReportSha256=ce["candidateReportSha256"],license="ODbL-1.0",attribution=ae["attribution"],
        status="position-hints-only",missionEligible=False,**result,
        outputSha256=stage.file_hash(output),outputBytes=output.stat().st_size,
        elapsedSeconds=round(time.monotonic()-start,3),peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        limitations=["only shared-QID POI pairs and direct candidate member rows; no general proximity matching",
                     "outside or unsupported geometry unavailable; area-area bbox only",
                     "point-in-area planar test includes holes, not physical identity or accessibility",
                     "no automatic merge, route, permission or mission eligibility"])
    with (out/"position-report.json").open("x",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(report,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
