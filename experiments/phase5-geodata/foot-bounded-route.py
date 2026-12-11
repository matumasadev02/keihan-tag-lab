"""Bounded research routes between exact graph node IDs, not travel advice."""
import argparse
from contextlib import closing
import heapq
import importlib.util
import json
import math
from pathlib import Path
import sqlite3
import time

spec=importlib.util.spec_from_file_location("foot",Path(__file__).with_name("foot-topology.py"))
foot=importlib.util.module_from_spec(spec)
spec.loader.exec_module(foot)
stage=foot.stage
BASE=Path(__file__).resolve().parent
MAX_VISITS=50000
MAX_DISTANCE_M=5000.0
WALK_MPS=1.2


def restriction_members(src):
    # Overexclude all direct restriction member ways/nodes, regardless of role or tags.
    # A nested relation is not supported: do not report routes with incomplete interpretation.
    ways,nodes=set(),set()
    nested=set()
    for kind,oid in src.execute("""SELECT m.member_kind,m.member_id FROM relation_member m
        JOIN relation r ON r.id=m.relation_id WHERE r.type='restriction'"""):
        {"w":ways,"n":nodes,"r":nested}[kind].add(oid)
    return ways,nodes,nested


def route(db,start,goal,blocked_ways,blocked_nodes,*,max_visits=MAX_VISITS,max_distance=MAX_DISTANCE_M):
    if not 1<=max_visits<=MAX_VISITS or not math.isfinite(max_distance) or not 0<max_distance<=MAX_DISTANCE_M:
        raise ValueError("invalid search limit")
    if any(db.execute("SELECT 1 FROM vertex WHERE node_id=?",(n,)).fetchone() is None for n in (start,goal)):
        return dict(status="endpoint-not-in-graph",visited=0)
    if start in blocked_nodes or goal in blocked_nodes:
        return dict(status="endpoint-excluded-by-restriction",visited=0)
    distance={start:0.0}
    previous={}
    queue=[(0.0,start)]
    visited=0
    pruned=False
    while queue:
        cost,u=heapq.heappop(queue)
        if cost!=distance[u]:
            continue
        if visited>=max_visits:
            return dict(status="visit-limit",visited=visited)
        visited+=1
        if u==goal:
            nodes=[u]
            edges=[]
            while u!=start:
                parent,way,ordinal,length=previous[u]
                edges.append(dict(wayId=way,ordinal=ordinal,fromNodeId=parent,toNodeId=u,distanceM=length))
                u=parent
                nodes.append(u)
            return dict(status="research-path-found",visited=visited,nodeIds=list(reversed(nodes)),
                        edges=list(reversed(edges)),distanceM=cost,
                        assumedWalkSeconds=cost/WALK_MPS)
        # Both indexed incidence queries; only shared IDs, no geometry intersections.
        for column,other in (("u","v"),("v","u")):
            for v,way,ordinal,length in db.execute(
                    f"SELECT {other},way_id,ordinal,distance_m FROM edge WHERE {column}=? ORDER BY way_id,ordinal",(u,)):
                if way in blocked_ways or v in blocked_nodes:
                    continue
                if not math.isfinite(length) or length<=0:
                    raise ValueError("invalid edge distance")
                new=cost+length
                if new>=distance.get(v,math.inf):
                    continue
                if new>max_distance:
                    pruned=True
                    continue
                distance[v]=new
                previous[v]=(u,way,ordinal,length)
                heapq.heappush(queue,(new,v))
    return dict(status="distance-limit" if pruned else "no-path-in-filtered-graph",visited=visited)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("staging_dir",type=Path)
    p.add_argument("road_dir",type=Path)
    p.add_argument("variant",choices=("B2","B3"))
    p.add_argument("start_node",type=int)
    p.add_argument("goal_node",type=int)
    p.add_argument("--max-visits",type=int,default=MAX_VISITS)
    p.add_argument("--max-distance",type=float,default=MAX_DISTANCE_M)
    args=p.parse_args()
    start_time=time.monotonic()
    if not args.staging_dir.is_absolute() or not args.road_dir.is_absolute():
        p.error("absolute input paths required")
    a,b=args.staging_dir.resolve(strict=True),args.road_dir.resolve(strict=True)
    repo=BASE.parents[1]
    for x,y in ((repo,a),(repo,b),(a,b)):
        stage.separate(x,y)
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    e=json.loads((BASE/"road-variants-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    se=json.loads((BASE/"foot-topology-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    sp=stage.read_regular(a,"staging.sqlite")
    sr=stage.read_regular(a,"staging-report.json")
    rp=stage.read_regular(b,"road-variants-report.json")
    gp=stage.read_regular(b,args.variant+".sqlite")
    sha=e["variants"][args.variant]["sqliteSha256"]
    def verify():
        for path,h in ((sp,e["stagingSha256"]),(sr,se["stagingReportSha256"]),(rp,e["reportSha256"]),(gp,sha)):
            if stage.file_hash(path)!=h:
                raise ValueError("fixed input mismatch")
        for path in (sp,gp):
            for suffix in ("-wal","-shm","-journal"):
                side=Path(str(path)+suffix)
                if side.exists() or side.is_symlink():
                    raise ValueError("input sidecar")
    verify()
    with closing(sqlite3.connect(sp.as_uri()+"?mode=ro",uri=True)) as src, closing(sqlite3.connect(gp.as_uri()+"?mode=ro",uri=True)) as graph:
        for db in (src,graph):
            db.execute("PRAGMA query_only=ON")
        ways,nodes,nested=restriction_members(src)
        if nested:
            result=dict(status="nested-restriction-unsupported",visited=0)
        else:
            result=route(graph,args.start_node,args.goal_node,ways,nodes,
                         max_visits=args.max_visits,max_distance=args.max_distance)
    verify()
    print(json.dumps(dict(schema="phase5-foot-bounded-route-v1",head=head,
        stagingSha256=e["stagingSha256"],graphSha256=sha,variant=args.variant,
        startNodeId=args.start_node,goalNodeId=args.goal_node,
        maxVisitedVertices=args.max_visits,maxDistanceM=args.max_distance,
        assumedWalkMps=WALK_MPS,excludedRestrictionWayIds=len(ways),
        excludedRestrictionNodeIds=len(nodes),nestedRestrictionIds=len(nested),
        **result,elapsedSeconds=round(time.monotonic()-start_time,3),
        missionEligible=False,license="ODbL-1.0",attribution=e["attribution"],
        limitations=["exact graph node IDs only; no station ownership or snapping",
                     "all direct staged restriction member ways/nodes excluded; not a pedestrian restriction interpreter",
                     "unstaged, incomplete or unknown restrictions and real traversal are unverified",
                     "undirected trial graph; assumed speed excludes stairs, signals, gates, delay and safety",
                     "no legal route, real travel time or mission eligibility"]),ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
