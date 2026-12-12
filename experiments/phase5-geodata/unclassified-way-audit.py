"""Bounded comparison of the fixed 102 unsupported way semantics; no new area export."""
import argparse
from collections import Counter
from contextlib import ExitStack
import importlib.util
import json
from pathlib import Path

BASE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("geo",BASE/"geodata-inspect.py")
geo=importlib.util.module_from_spec(spec)
spec.loader.exec_module(geo)
POI_KEYS=("tourism","historic","amenity","leisure","artwork_type")
LINE_KEYS=("highway","railway","waterway","barrier")


def targets(rows):
    ids=set()
    for row in rows:
        if row["missionEligible"] is not False:
            raise ValueError("invalid diagnostic scope")
        for detail in row["endpointReasons"]:
            if detail["status"]=="semantics-not-supported":
                oid=detail["osmId"]
                if detail["kind"]!="w" or type(oid) is not int or oid<=0:
                    raise ValueError("invalid typed identity")
                ids.add(oid)
    return sorted(ids)


def classify(tags,refs,positions):
    closed=len(refs)>=4 and refs[0]==refs[-1] and len(set(refs[:-1]))>=3
    unique_ring=closed and len(set(refs[:-1]))==len(refs)-1
    covered=all(n in positions and positions[n][2]==1 for n in refs)
    if not unique_ring or not covered:
        return "geometry-or-boundary-unconfirmed"
    if tags.get("area")=="no" or any(k in tags for k in LINE_KEYS):
        return "line-or-area-exclusion"
    if tags.get("area")=="yes" and any(k in tags for k in POI_KEYS):
        return "explicit-area-poi-hint"
    if any(k in tags for k in POI_KEYS):
        return "closed-poi-without-explicit-area"
    return "no-supported-poi-semantics"


def inspect(src,areas,ids):
    results=[]
    for oid in ids:
        cl=areas.execute("SELECT geometry_status,semantic_status,export_status FROM classification WHERE kind='w' AND osm_id=?",(oid,)).fetchone()
        way=src.execute("SELECT node_refs_json,tags_json FROM way WHERE id=?",(oid,)).fetchone()
        if cl is None or cl[2]!="semantics-not-supported" or way is None:
            raise ValueError("fixed classification mismatch")
        refs,tags=map(json.loads,way)
        pos={}
        for n in set(refs):
            z=src.execute("SELECT lon,lat,inside_boundary FROM node WHERE id=?",(n,)).fetchone()
            if z is not None:
                pos[n]=z
        status=classify(tags,refs,pos)
        results.append(dict(osmType="way",osmId=oid,baselineStatus=cl[2],
            baselineGeometryStatus=cl[0],baselineSemanticStatus=cl[1],
            comparisonStatus=status,tags=tags,nodeCount=len(refs),distinctNodeCount=len(set(refs)),
            missingNodeCount=len(set(refs)-set(pos)),outsideNodeCount=sum(z[2]!=1 for z in pos.values()),
            closed=bool(refs and refs[0]==refs[-1]),missionEligible=False))
    return results


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("output",type=Path)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    a=p.parse_args()
    if not a.output.is_absolute() or not a.root.is_absolute():
        raise ValueError("absolute paths required")
    root=a.root.resolve(strict=True)
    out=a.output.parent.resolve(strict=True)/a.output.name
    for x in (root,geo.REPO):
        geo.stage.separate(x,out)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    e=geo.evidence("position-unavailable")
    rows=geo.read_rows(root,"unavailable-position-hints.jsonl",e["outputSha256"])
    ids=targets(rows)
    if len(rows)!=e["unavailablePairs"] or len(ids)!=e["distinctTypedEndpointCounts"]["semantics-not-supported"] or len(ids)!=102:
        raise ValueError("fixed target count mismatch")
    with ExitStack() as stack:
        src=stack.enter_context(geo.read_db(geo.locate(root,"staging.sqlite",e["stagingSha256"]),e["stagingSha256"]))
        areas=stack.enter_context(geo.read_db(geo.locate(root,"poi-area.sqlite",e["areaSha256"]),e["areaSha256"]))
        results=inspect(src,areas,ids)
    geo.locate(root,"unavailable-position-hints.jsonl",e["outputSha256"])
    if geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("checkout changed")
    report=dict(schema="phase5-unclassified-way-audit-v1",head=head,sourceSha256=e["outputSha256"],
        stagingSha256=e["stagingSha256"],areaSha256=e["areaSha256"],targetCount=len(results),
        baselineStatusCounts={"semantics-not-supported":len(results)},
        comparisonCounts=dict(Counter(r["comparisonStatus"] for r in results)),rows=results,
        status="diagnostics-only",missionEligible=False,license="ODbL-1.0",attribution=e["attribution"],
        limitations=["closed node ring and inside-boundary flags are not polygon validity or access",
                     "explicit area POI is a conservative comparison hint, not a stored area",
                     "no geometry creation or identity merge; no mission eligibility"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in report.items() if k!="rows"},ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
