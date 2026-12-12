"""Fixed 45-POI contact comparison: exact, explicit membership, proximity hints only."""
import argparse
from collections import Counter,defaultdict
from contextlib import ExitStack
import hashlib
import importlib.util
import json
import math
from pathlib import Path

BASE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("route_query",BASE/"geodata-route-query.py")
rq=importlib.util.module_from_spec(spec)
spec.loader.exec_module(rq)
geo=rq.geo
REPORT_SHA="6d8a3930f6e87d91d21a18b81f60c7bc9e1d24b7318b2088822e7e12f62c57b3"
REPORT_HEAD="affa6c44a540aa38b25bf12dc0275075f5c9b422"
RADIUS=100
CAP=20


def target_rows(report):
    if report["schema"]!="phase5-integrated-route-query-v1" or report["missionEligible"] is not False:
        raise ValueError("invalid report")
    ids={}
    for group in report["groups"]:
        for row in group["results"]:
            n=row["osmId"]
            if (row["osmType"]!="node" or type(n) is not int or n<=0 or n in ids or row["missionEligible"] is not False
                or row["routeReason"]!="goal-not-exact-graph-node" or row["routeStatus"]!="unknown-connection"
                or row["distanceM"] is not None):
                raise ValueError("fixed target mismatch")
            ids[n]=(group["stationId"],row)
    return ids


def nearby(graph,x,y):
    d=math.degrees(RADIUS/6371008.8)
    w=d/math.cos(math.radians(abs(y)+d))
    count=0
    best=[]
    for n,u,v in graph.execute("SELECT node_id,lon,lat FROM vertex WHERE lon BETWEEN ? AND ? AND lat BETWEEN ? AND ?",(x-w,x+w,y-d,y+d)):
        dist=geo.distance(x,y,u,v)
        if dist<=RADIUS:
            count+=1
            best.append((dist,n))
    best.sort()
    return dict(vertexCount=count,nearest=[dict(nodeId=n,straightLineDistanceM=round(dist,3)) for dist,n in best[:3]],
                obstacleStatus="not-assessed",connectionStatus="proximity-hint-only")


def inspect(src,graph,targets):
    wanted=set(targets)
    ways=defaultdict(list)
    rels=defaultdict(list)
    way_counts=Counter()
    rel_counts=Counter()
    # Single sequential scan, deterministic order; keep every count, bounded examples.
    for wid,raw,refs_raw in src.execute("SELECT id,tags_json,node_refs_json FROM way ORDER BY id"):
        refs=json.loads(refs_raw)
        for i,n in enumerate(refs):
            if n not in wanted:
                continue
            way_counts[n]+=1
            if len(ways[n])>=CAP:
                continue
            tags=json.loads(raw)
            cl=graph.execute("SELECT status FROM way_classification WHERE way_id=?",(wid,)).fetchone()
            adjacent=sorted(set(refs[max(0,i-1):i]+refs[i+1:i+2])-{n})
            ways[n].append(dict(wayId=wid,ordinal=i,tags=tags,
                graphWayStatus=cl[0] if cl else None,adjacentNodes=[
                    dict(nodeId=v,graphVertexPresent=graph.execute("SELECT 1 FROM vertex WHERE node_id=?",(v,)).fetchone() is not None)
                    for v in adjacent]))
    bind=sorted(wanted)
    if bind:
        for n,r,o,role,raw in src.execute("SELECT m.member_id,m.relation_id,m.ordinal,m.role,r.tags_json FROM relation_member m JOIN relation r ON r.id=m.relation_id WHERE m.member_kind='n' AND m.member_id IN ("+
            ",".join("?" for _ in bind)+") ORDER BY m.member_id,m.relation_id,m.ordinal",bind):
            rel_counts[n]+=1
            if len(rels[n])<CAP:
                rels[n].append(dict(relationId=r,ordinal=o,role=role,tags=json.loads(raw)))
    rows=[]
    for n,(sid,old) in sorted(targets.items()):
        p=src.execute("SELECT lon,lat,inside_boundary,tags_json FROM node WHERE id=?",(n,)).fetchone()
        if p is None or p[2]!=1 or (p[0],p[1])!=(old["geometry"]["lon"],old["geometry"]["lat"]) or json.loads(p[3]).get("tourism")!="artwork":
            raise ValueError("fixed POI mismatch")
        exact=graph.execute("SELECT 1 FROM vertex WHERE node_id=?",(n,)).fetchone() is not None
        rows.append(dict(osmType="node",osmId=n,stationId=sid,name=old["name"],exactGraphVertex=exact,
            wayMemberCount=way_counts[n],wayHints=ways[n],relationMemberCount=rel_counts[n],relationHints=rels[n],
            membershipTruncated=way_counts[n]>CAP or rel_counts[n]>CAP,
            proximity=nearby(graph,p[0],p[1]),routeStatus="unknown-connection",distanceM=None,missionEligible=False))
    return rows


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("report",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    a=p.parse_args()
    if not all(x.is_absolute() for x in (a.report,a.output,a.root)) or a.report.is_symlink():
        raise ValueError("absolute nonsymlink input required")
    root=a.root.resolve(strict=True)
    out=a.output.parent.resolve(strict=True)/a.output.name
    for x in (root,geo.REPO,a.report.resolve(strict=True)):
        geo.stage.separate(x,out)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    geo.stage.run_git(geo.REPO,"merge-base","--is-ancestor",REPORT_HEAD,head)
    if geo.stage.file_hash(a.report)!=REPORT_SHA or a.report.stat().st_size!=68879:
        raise ValueError("fixed report mismatch")
    report=json.loads(a.report.read_text(encoding="utf-8"))
    fixed=rq.snapshot()
    sid=hashlib.sha256(json.dumps(fixed,sort_keys=True,separators=(",",":")).encode()).hexdigest()
    if report["head"]!=REPORT_HEAD or report["inputSha256"]!=fixed or report["snapshotId"]!=sid:
        raise ValueError("snapshot mismatch")
    targets=target_rows(report)
    if len(targets)!=45 or sum(g["untestedMatches"] for g in report["groups"])!=44:
        raise ValueError("fixed counts mismatch")
    with ExitStack() as stack:
        src=stack.enter_context(geo.read_db(geo.locate(root,"staging.sqlite",fixed["staging"]),fixed["staging"]))
        graph=stack.enter_context(geo.read_db(geo.locate(root,"B3.sqlite",fixed["B3"]),fixed["B3"]))
        rows=inspect(src,graph,targets)
    if any(r["exactGraphVertex"] for r in rows):
        raise ValueError("baseline exact membership changed")
    if geo.stage.file_hash(a.report)!=REPORT_SHA or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    result=dict(schema="phase5-poi-contact-evidence-v1",head=head,inputReportSha256=REPORT_SHA,
        snapshotId=sid,inputSha256=fixed,targetCount=len(rows),untestedMatches=44,
        counts=dict(exact=sum(r["exactGraphVertex"] for r in rows),
                    wayMembership=sum(r["wayMemberCount"]>0 for r in rows),
                    relationMembership=sum(r["relationMemberCount"]>0 for r in rows),
                    adjacentGraphNodeInRetainedHints=sum(any(v["graphVertexPresent"] for w in r["wayHints"] for v in w["adjacentNodes"]) for r in rows),
                    nearbyVertex=sum(r["proximity"]["vertexCount"]>0 for r in rows)),
        rows=rows,status="diagnostics-only",missionEligible=False,license="ODbL-1.0",attribution=geo.ATTRIBUTION,
        limitations=["membership is evidence only, not a traversable connector",
                     "proximity to vertices within 100m; not segment projection, no obstacle or access check",
                     "no new edge, snapping, route distance, or eligibility; 44 untested matches remain unknown"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in result.items() if k!="rows"},ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
