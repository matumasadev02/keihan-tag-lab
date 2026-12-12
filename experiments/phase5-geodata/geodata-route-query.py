"""Research-only route condition on semantic point search; no station ownership inferred."""
import argparse
from collections import Counter
from contextlib import ExitStack
import hashlib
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
spatial=load("geodata-spatial-query")
semantic=spatial.semantic
geo=semantic.geo
probe=load("foot-fixed-route-probes")
routing=probe.routing
CAP=20

def snapshot():
    road=geo.evidence("road-variants")
    contact=geo.evidence("entrance-contact")
    if contact["roadReportSha256"]!=road["reportSha256"] or contact["stagingSha256"]!=road["stagingSha256"]:
        raise ValueError("evidence chain mismatch")
    return dict(spatial.fixed_snapshot(),staging=road["stagingSha256"],contact=contact["outputSha256"],
                B2=road["variants"]["B2"]["sqliteSha256"],B3=road["variants"]["B3"]["sqliteSha256"])

def validate(q,stations):
    if not isinstance(q,dict) or set(q)!={"queryId","snapshotId","scope","limit","filters","route"}:
        raise ValueError("invalid route query keys")
    base={k:v for k,v in q.items() if k!="route"}
    _,ids,radius=spatial.validate(base,stations)
    if len(ids)>3 or base["limit"]>CAP:
        raise ValueError("at most 3 stations and 20 returned rows per station")
    rt=q["route"]
    if (not isinstance(rt,dict) or set(rt)!={"variant","startPolicy","maxDistanceM","maxVisitedVertices"}
        or rt["variant"] not in ("B2","B3") or rt["startPolicy"] not in ("confirmed-only","adjacent-hint-research-only")
        or type(rt["maxDistanceM"]) not in (float,int) or not math.isfinite(rt["maxDistanceM"])
        or not 0<rt["maxDistanceM"]<=routing.MAX_DISTANCE_M or type(rt["maxVisitedVertices"]) is not int
        or not 1<=rt["maxVisitedVertices"]<=routing.MAX_VISITS):
        raise ValueError("invalid route parameters")
    return base,ids,radius,rt

def attach(graph,row,start,rt,ways,nodes,nested):
    result=dict(row,stationConnectionStatus="unknown",routeStatus="unknown-connection",distanceM=None,
                assumedWalkSeconds=None,startHint=start,routeReason="station-ownership-unconfirmed",missionEligible=False)
    if start is None:
        return result
    if row["osmType"]!="node" or not probe.present(graph,row["osmId"]):
        return dict(result,routeReason="goal-not-exact-graph-node")
    if nested:
        return dict(result,routeStatus="restriction-unsupported",routeReason="nested-restriction-unsupported")
    r=routing.route(graph,start["startNodeId"],row["osmId"],ways,nodes,
                    max_visits=rt["maxVisitedVertices"],max_distance=rt["maxDistanceM"])
    status=r["status"]
    mapped={"research-path-found":"reached-research-only","distance-limit":"bound-exceeded",
            "visit-limit":"bound-exceeded","no-path-in-filtered-graph":"not-reached",
            "endpoint-excluded-by-restriction":"restriction-unsupported","endpoint-not-in-graph":"unknown-connection"}[status]
    return dict(result,routeStatus=mapped,routeReason=status,distanceM=r.get("distanceM"),
        assumedWalkSeconds=r.get("assumedWalkSeconds"),visited=r["visited"],
        researchAssumption="adjacent exact node only; station ownership and access unknown")

def search(points,graph,attrs,states,adj,stations,contacts,ways,nodes,nested,q):
    base,ids,radius,rt=validate(q,stations)
    groups=[]
    # Evaluate at most 20 semantic matches per station in deterministic spherical order.
    # Any remaining matches are explicitly untested; no claim of global route ordering.
    for sid in ids:
        s=stations[sid]
        start=None if rt["startPolicy"]=="confirmed-only" else probe.start_hint(graph,contacts,rt["variant"],sid)
        request=dict(base,scope="all",limit=CAP)
        match=semantic.search(geo.near_points(points,s["lng"],s["lat"],radius),attrs,states,adj,request,
            sort_key=lambda row:(row["geometry"]["straightLineDistanceM"],row["osmType"],row["osmId"]))
        rows=[attach(graph,row,start,rt,ways,nodes,nested) for row in match["results"]]
        rows.sort(key=lambda r:(r["distanceM"] is None,r["distanceM"] if r["distanceM"] is not None else 0,r["osmType"],r["osmId"]))
        counts=Counter(row["routeStatus"] for row in rows)
        groups.append(dict(stationId=sid,startHint=start,scanned=match["scanned"],
            semanticMatches=match["totalMatches"],semanticStatusCounts=match["statusCounts"],
            routeEvaluated=len(rows),untestedMatches=match["totalMatches"]-len(rows),
            routeStatusCounts=dict(counts),resultTruncated=len(rows)>q["limit"] or match["resultTruncated"],
            results=rows[:q["limit"]],missionEligible=False))
    return dict(query=q,groups=groups,status="research-only",missionEligible=False,
        limitations=["points within spherical prefilter only; no area route endpoint",
            "at most 20 matches per station tested; untested matches may be closer by route",
            "confirmed-only returns unknown until explicit station connections are validated",
            "adjacent-hint research assumption is not station membership, actual travel or access"])

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    p.add_argument("--snapshot",action="store_true")
    p.add_argument("--query",type=Path)
    a=p.parse_args()
    if a.snapshot==bool(a.query):
        p.error("choose --snapshot or --query")
    fixed=snapshot()
    sid=hashlib.sha256(json.dumps(fixed,sort_keys=True,separators=(",",":")).encode()).hexdigest()
    if a.snapshot:
        print(json.dumps(dict(snapshotId=sid,inputSha256=fixed),indent=2))
        return
    q=json.loads(a.query.read_text(encoding="utf-8"))
    if q.get("snapshotId")!=sid:
        raise ValueError("snapshot mismatch")
    root=a.root.resolve(strict=True)
    sp=geo.REPO/"data/keihan-3way/stations.json"
    if geo.stage.file_hash(sp)!=fixed["stations"]:
        raise ValueError("station snapshot mismatch")
    all_stations=json.loads(sp.read_text(encoding="utf-8"))
    stations={s["id"]:s for s in all_stations}
    if len(all_stations)!=59 or len(stations)!=59:
        raise ValueError("fixed station count mismatch")
    _,_,_,rt=validate(q,stations)
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    if geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("clean checkout required")
    attrs,states,adj=geo.attributes(root)
    contacts=geo.read_rows(root,"entrance-contact-hints.jsonl",fixed["contact"])
    if len(contacts)!=geo.evidence("entrance-contact")["outputRows"] or any(r["missionEligible"] is not False for r in contacts):
        raise ValueError("contact scope mismatch")
    with ExitStack() as stack:
        def db(name,key):
            return stack.enter_context(geo.read_db(geo.locate(root,name,fixed[key]),fixed[key]))
        points=db("node-search.sqlite","points")
        graph=db(rt["variant"]+".sqlite",rt["variant"])
        staging=db("staging.sqlite","staging")
        ways,nodes,nested=routing.restriction_members(staging)
        result=search(points,graph,attrs,states,adj,stations,contacts,ways,nodes,nested,q)
    for name,key in (("attribute-candidates.jsonl","initialAttributes"),("target-attribute-candidates.jsonl","additionalAttributes"),
        ("entrance-contact-hints.jsonl","contact"),("poi-area.sqlite","areas"),
        ("B2.sqlite","B2"),("B3.sqlite","B3")):
        geo.locate(root,name,fixed[key])
    if geo.stage.file_hash(sp)!=fixed["stations"] or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    print(json.dumps(dict(schema="phase5-integrated-route-query-v1",head=head,snapshotId=sid,inputSha256=fixed,
        assumedWalkMps=routing.WALK_MPS,nestedRestrictionIds=len(nested),**result),ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
