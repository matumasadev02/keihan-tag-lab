"""Conservative local planar coordinate audit, not area semantics or access.

Exact integer predicates on OSM 1e-7 degree coordinates. Reject ambiguous
touching/nesting; stop large cases at a deterministic comparison budget.
"""
from collections import Counter
import importlib.util
import json
import math
from pathlib import Path
import resource
import shutil
import sqlite3
import sys
import time

spec=importlib.util.spec_from_file_location("structural",Path(__file__).with_name("poi-geometry-audit.py"))
structural=importlib.util.module_from_spec(spec)
spec.loader.exec_module(structural)
stage=structural.stage
MAX_CHECKS=500000


class BudgetExceeded(Exception):
    pass


class Budget:
    def __init__(self,limit=MAX_CHECKS):
        self.left=limit
    def tick(self):
        self.left-=1
        if self.left<0:
            raise BudgetExceeded()


def orient(a,b,c):
    return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])


def on_segment(a,b,p):
    return (orient(a,b,p)==0 and min(a[0],b[0])<=p[0]<=max(a[0],b[0])
            and min(a[1],b[1])<=p[1]<=max(a[1],b[1]))


def intersects(a,b,c,d):
    if (max(a[0],b[0])<min(c[0],d[0]) or max(c[0],d[0])<min(a[0],b[0])
        or max(a[1],b[1])<min(c[1],d[1]) or max(c[1],d[1])<min(a[1],b[1])):
        return False
    x,y,z,w=orient(a,b,c),orient(a,b,d),orient(c,d,a),orient(c,d,b)
    return ((x*y<0 and z*w<0) or on_segment(a,b,c) or on_segment(a,b,d)
            or on_segment(c,d,a) or on_segment(c,d,b))


def ring_status(ring,budget):
    if len(ring)<4 or ring[0]!=ring[-1]:
        return "not-closed"
    points=ring[:-1]
    if len(set(points))!=len(points):
        return "duplicate-coordinate"
    n=len(points)
    for i,b in enumerate(points):
        a,c=points[i-1],points[(i+1)%n]
        if orient(a,b,c)==0 and (a[0]-b[0])*(c[0]-b[0])+(a[1]-b[1])*(c[1]-b[1])>0:
            return "adjacent-overlap"
    for i in range(n):
        for j in range(i+2,n):
            if i==0 and j==n-1:
                continue
            budget.tick()
            if intersects(ring[i],ring[i+1],ring[j],ring[j+1]):
                return "self-intersection"
    area2=sum(a[0]*b[1]-a[1]*b[0] for a,b in zip(ring,ring[1:]))
    return "zero-area" if area2==0 else "simple-ring"


def locate(p,ring,budget):
    """-1 outside, 0 boundary, 1 inside, exact ray crossing."""
    inside=False
    for a,b in zip(ring,ring[1:]):
        budget.tick()
        if on_segment(a,b,p):
            return 0
        if (a[1]>p[1])!=(b[1]>p[1]):
            o=orient(a,b,p)
            if (o>0)==(b[1]>a[1]):
                inside=not inside
    return 1 if inside else -1


def rings_touch(a,b,budget):
    for p,q in zip(a,a[1:]):
        for u,v in zip(b,b[1:]):
            budget.tick()
            if intersects(p,q,u,v):
                return True
    return False


def polygon_status(outer,inner,limit=MAX_CHECKS):
    budget=Budget(limit)
    if not outer:
        return "no-outer"
    try:
        for ring in outer+inner:
            s=ring_status(ring,budget)
            if s!="simple-ring":
                return s
        rings=outer+inner
        for i,a in enumerate(rings):
            for b in rings[i+1:]:
                if rings_touch(a,b,budget):
                    return "ring-touch-or-cross"
        for group in (outer,inner):
            for i,a in enumerate(group):
                for b in group[i+1:]:
                    if locate(a[0],b,budget)>=0 or locate(b[0],a,budget)>=0:
                        return "nested-same-role-unsupported"
        for hole in inner:
            if sum(locate(hole[0],shell,budget)==1 for shell in outer)!=1:
                return "hole-not-in-one-outer"
        return "simple-planar-area-candidate"
    except BudgetExceeded:
        return "comparison-budget-exhausted"


def coordinates(db,refs):
    values={}
    ids=sorted(set(refs))
    for i in range(0,len(ids),500):
        part=ids[i:i+500]
        for oid,x,y in db.execute("SELECT id,lon,lat FROM node WHERE id IN ("+
                                  ",".join("?" for _ in part)+")",part):
            # Limit the planar approximation to a broad local Kansai window.
            if not (math.isfinite(x) and math.isfinite(y) and 134<=x<=137 and 33<=y<=36):
                return None
            xi,yi=round(x*10**7),round(y*10**7)
            if abs(x*10**7-xi)>1e-5 or abs(y*10**7-yi)>1e-5:
                return None
            values[oid]=(xi,yi)
    if len(values)!=len(ids):
        return None
    return [values[i] for i in refs]


def relation_coordinate_status(db,oid,kind):
    s,outer,inner=structural.relation_rings(db,oid,kind)
    if s!="rings-structural":
        return "structural:"+s
    shells=[coordinates(db,p) for p in outer]
    holes=[coordinates(db,p) for p in inner]
    if any(p is None for p in shells+holes):
        return "coordinate-unavailable-or-unsupported"
    return polygon_status(shells,holes)


def audit(db):
    counts={k:Counter() for k in ("w","r","multipolygonAll")}
    area_flags=Counter()
    for oid,tags_json in db.execute("SELECT w.id,w.tags_json FROM way w JOIN poi_candidate p ON p.kind='w' AND p.object_id=w.id ORDER BY w.id"):
        s,refs=structural.way_refs(db,oid)
        if s!="closed-ring-structural":
            counts["w"]["structural:"+s]+=1
            continue
        coords=coordinates(db,refs)
        status="coordinate-unavailable-or-unsupported" if coords is None else polygon_status([coords],[])
        counts["w"][status]+=1
        if status=="simple-planar-area-candidate":
            flag=json.loads(tags_json).get("area")
            area_flags["explicit-yes" if flag=="yes" else "explicit-no" if flag=="no" else "unspecified-or-other"]+=1
    for oid,kind in db.execute("SELECT r.id,r.type FROM relation r JOIN poi_candidate p ON p.kind='r' AND p.object_id=r.id ORDER BY r.id"):
        counts["r"][relation_coordinate_status(db,oid,kind)]+=1
    for (oid,) in db.execute("SELECT id FROM relation WHERE type='multipolygon' ORDER BY id"):
        counts["multipolygonAll"][relation_coordinate_status(db,oid,"multipolygon")]+=1
    return dict(statusCounts={k:dict(sorted(v.items())) for k,v in counts.items()},
                simpleWayAreaFlags=dict(sorted(area_flags.items())))


def main():
    if len(sys.argv)!=3:
        raise SystemExit("usage: python3 -B poi-coordinate-audit.py ABSOLUTE_STAGING_DIR NEW_ABSOLUTE_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b=map(Path,sys.argv[1:])
    if not a.is_absolute() or not b.is_absolute():
        raise ValueError("absolute paths required")
    src=a.resolve(strict=True)
    out=b.parent.resolve(strict=True)/b.name
    for x,y in [(repo,src),(repo,out),(src,out)]:
        stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("new output directory and 1 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    base=repo/"experiments/phase5-geodata"
    e=json.loads((base/"staging-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    search=json.loads((base/"node-search-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    dbpath=stage.read_regular(src,"staging.sqlite")
    report=stage.read_regular(src,"staging-report.json")
    def verify():
        if stage.file_hash(dbpath)!=e["sqliteSha256"] or stage.file_hash(report)!=search["stagingReportSha256"]:
            raise ValueError("fixed staging input mismatch")
        for suffix in ("-wal","-shm","-journal"):
            p=Path(str(dbpath)+suffix)
            if p.exists() or p.is_symlink():
                raise ValueError("source database has sidecar")
    verify()
    stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    out.mkdir(mode=0o700)
    db=sqlite3.connect(dbpath.as_uri()+"?mode=ro",uri=True)
    try:
        db.execute("PRAGMA query_only=ON")
        result=audit(db)
    finally:
        db.close()
    for kind in ("w","r"):
        if sum(result["statusCounts"][kind].values())!=e["poiCandidateObjects"][kind]:
            raise ValueError("POI candidate count mismatch")
    expected=sum(g["relations"] for g in e["relationGroups"] if g["type"]=="multipolygon")
    if sum(result["statusCounts"]["multipolygonAll"].values())!=expected:
        raise ValueError("multipolygon count mismatch")
    verify()
    result=dict(schema="phase5-geodata-poi-coordinate-audit-v1",head=head,stagingSha256=e["sqliteSha256"],
        stagingReportSha256=search["stagingReportSha256"],sourceSha256=e["sourceSha256"],boundarySha256=e["boundarySha256"],
        license="ODbL-1.0",status="coordinate-diagnostics-only",missionEligible=False,**result,
        comparisonLimitPerObject=MAX_CHECKS,elapsedSeconds=round(time.monotonic()-start,3),
        peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        limitations=["local planar predicates in integer 1e-7 degree coordinates; not metric area or geodesic geometry",
                     "touching and same-role nesting conservatively unsupported, including some valid geometries",
                     "closed way is not necessarily an area; explicit area tag counts are not a full semantic classifier",
                     "no geometry export, repair, boundary clip, deduplication, walking or mission eligibility"])
    with (out/"coordinate-audit-report.json").open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
