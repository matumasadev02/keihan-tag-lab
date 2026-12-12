"""Separate bounded area overlay for 102 audited ways; never a route endpoint."""
import argparse
from collections import Counter
from contextlib import ExitStack
import importlib.util
import json
import math
from pathlib import Path

BASE=Path(__file__).resolve().parent
def load(name):
    spec=importlib.util.spec_from_file_location(name,BASE/(name+".py"))
    m=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m
geo=load("geodata-inspect")
area=load("poi-area-db")
AUDIT_SHA="c7ec79e14db043deee3d186fac2d6cfb7eeae8afc24488f12a697274d13184a1"
AUDIT_HEAD="b81570212c070e314bfd4a9287bdf392b7bd1a7e"
# Narrow tag values, explicitly not a complete OSM area semantics specification.
ALLOW={"historic":{"castle","heritage","archaeological_site","monastery","palace","manor"},
       "amenity":{"place_of_worship","fountain"},
       "leisure":{"pitch","swimming_pool","golf_course","track","stadium"}}
EXCLUDE={"amenity":{"school","university","kindergarten","social_facility","hospital","clinic","prison",
                    "police","driving_school","training","vehicle_inspection"},
         "access":{"private","no","customers","permit"}}


def rule(tags):
    if any(tags.get(k) in values for k,values in EXCLUDE.items()):
        return "excluded-sensitive-or-access-tag",[]
    if area.semantic("w",tags)!="unknown-area-semantics":
        return "not-unknown-area-semantics",[]
    matched=sorted(k+"="+tags[k] for k,values in ALLOW.items() if tags.get(k) in values)
    return ("allowed-tag-trial" if matched else "outside-allowlist"),matched


def inspect(src,areas,audit,bounds):
    rows=[]
    seen=set()
    for old in sorted(audit,key=lambda r:r["osmId"]):
        oid=old["osmId"]
        if old["osmType"]!="way" or type(oid) is not int or oid<=0 or oid in seen or old["missionEligible"] is not False:
            raise ValueError("invalid audit identity")
        seen.add(oid)
        raw=src.execute("SELECT tags_json FROM way WHERE id=?",(oid,)).fetchone()
        cl=areas.execute("SELECT geometry_status,semantic_status,export_status FROM classification WHERE kind='w' AND osm_id=?",(oid,)).fetchone()
        if raw is None or json.loads(raw[0])!=old["tags"] or cl!=(old["baselineGeometryStatus"],old["baselineSemanticStatus"],"semantics-not-supported"):
            raise ValueError("audit/source mismatch")
        if areas.execute("SELECT 1 FROM area_candidate WHERE kind='w' AND osm_id=?",(oid,)).fetchone():
            raise ValueError("overlay duplicates baseline area")
        tags=json.loads(raw[0])
        result,matched=rule(tags)
        row=dict(osmType="way",osmId=oid,tags=tags,matchedTags=matched,geometry=None,
                 baselineStatus=cl[2],routeStatus="unknown-connection",distanceM=None,missionEligible=False)
        if old["comparisonStatus"]!="closed-poi-without-explicit-area":
            result="geometry-or-boundary-unconfirmed"
        elif result=="allowed-tag-trial":
            status,polygons=area.geometry(src,"w",oid)
            if status!="simple-planar-area-candidate" or polygons is None:
                result="geometry-not-supported"
            else:
                x0,x1,y0,y1=area.bounds_of(polygons)
                w,e,s,n=bounds
                if not (w<=x0<=x1<=e and s<=y0<=y1<=n):
                    result="bbox-not-contained"
                else:
                    row["geometry"]={"bbox":[x0/1e7,y0/1e7,x1/1e7,y1/1e7]}
                    result="research-area-overlay"
        rows.append(dict(row,status=result))
    return rows


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("audit",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    a=p.parse_args()
    if not all(x.is_absolute() for x in (a.audit,a.output,a.root)) or a.audit.is_symlink():
        raise ValueError("absolute nonsymlink input required")
    root=a.root.resolve(strict=True)
    inp=a.audit.resolve(strict=True)
    out=a.output.parent.resolve(strict=True)/a.output.name
    for x in (root,geo.REPO,inp):
        geo.stage.separate(x,out)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    geo.stage.run_git(geo.REPO,"merge-base","--is-ancestor",AUDIT_HEAD,head)
    if geo.stage.file_hash(inp)!=AUDIT_SHA or inp.stat().st_size!=101193:
        raise ValueError("fixed audit mismatch")
    audit=json.loads(inp.read_text(encoding="utf-8"))
    e=geo.evidence("area")
    u=geo.evidence("position-unavailable")
    acq=geo.evidence("acquisition")
    if (audit["head"]!=AUDIT_HEAD or audit["sourceSha256"]!=u["outputSha256"] or
        audit["stagingSha256"]!=e["stagingSha256"] or audit["areaSha256"]!=e["sqliteSha256"] or
        audit["missionEligible"] is not False or audit["targetCount"]!=102 or len(audit["rows"])!=102 or
        acq["source"]["boundarySha256"]!=e["boundarySha256"]):
        raise ValueError("evidence chain mismatch")
    ring=acq["boundary"]["geometry"]["coordinates"][0]
    bounds=(math.floor(min(p[0] for p in ring)*1e7),math.ceil(max(p[0] for p in ring)*1e7),
            math.floor(min(p[1] for p in ring)*1e7),math.ceil(max(p[1] for p in ring)*1e7))
    with ExitStack() as stack:
        src=stack.enter_context(geo.read_db(geo.locate(root,"staging.sqlite",e["stagingSha256"]),e["stagingSha256"]))
        areas=stack.enter_context(geo.read_db(geo.locate(root,"poi-area.sqlite",e["sqliteSha256"]),e["sqliteSha256"]))
        rows=inspect(src,areas,audit["rows"],bounds)
    if geo.stage.file_hash(inp)!=AUDIT_SHA or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    report=dict(schema="phase5-bounded-area-overlay-v1",head=head,auditSha256=AUDIT_SHA,
        stagingSha256=e["stagingSha256"],baselineAreaSha256=e["sqliteSha256"],boundarySha256=e["boundarySha256"],
        allowlist={k:sorted(v) for k,v in ALLOW.items()},exclude={k:sorted(v) for k,v in EXCLUDE.items()},
        baselineAccepted=0,comparisonCounts=dict(Counter(r["status"] for r in rows)),rows=rows,
        status="research-only",missionEligible=False,license="ODbL-1.0",attribution=e["attribution"],
        limitations=["bounded 102-way overlay only; not general area classification",
            "geometry revalidated with existing planar algorithm; bbox not access or route endpoint",
            "tags do not establish permission; no automatic merging or baseline DB mutation"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in report.items() if k!="rows"},ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
