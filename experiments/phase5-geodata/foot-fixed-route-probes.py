"""Fixed research-only route probes; contact proximity is not station membership."""
import argparse
from collections import Counter
from contextlib import ExitStack
import importlib.util
import json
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
STATIONS=("jr_kyoto","jr_takatsuki","jr_osaka")
VARIANTS=("B2","B3")
RADIUS=1000
GOALS=3
ACCEPTED={"explicit-foot-trial","default-foot-trial"}


def present(db,n):
    return db.execute("SELECT 1 FROM vertex WHERE node_id=?",(n,)).fetchone() is not None


def start_hint(db,contacts,variant,station):
    hints=set()
    for row in contacts:
        if (row["variant"]!=variant or station not in row["stationCandidates"]
                or row["status"]!="adjacent-graph-contact-hint"):
            continue
        for w in row["wayContacts"]:
            if w["wayStatus"] not in ACCEPTED:
                continue
            for n in w["adjacentGraphNodeIds"]:
                if n not in w["adjacentNodeIds"] or not present(db,n):
                    raise ValueError("fixed adjacency mismatch")
                if n!=row["nodeId"]:
                    hints.add((row["nodeId"],w["wayId"],w["ordinal"],n))
    if not hints:
        return None
    entrance,way,ordinal,node=min(hints)
    return dict(entranceNodeId=entrance,wayId=way,ordinal=ordinal,startNodeId=node,
                stationOwnership="unknown",basis="contact-adjacent-exact-node")


def probe(graph,points,contacts,variant,station,ways,nodes,nested):
    sid=station["id"]
    start=start_hint(graph,contacts,variant,sid)
    row=dict(stationId=sid,variant=variant,startHint=start,goals=[],missionEligible=False)
    if start is None:
        return dict(row,status="no-start-contact")
    selected=[]
    for kind,oid,tags,geometry in geo.near_points(points,station["lng"],station["lat"],RADIUS):
        if kind=="n" and oid!=start["startNodeId"] and present(graph,oid):
            selected.append((oid,geometry))
            if len(selected)==GOALS:
                break
    if not selected:
        return dict(row,status="no-exact-poi-goal")
    for oid,geometry in selected:
        t=time.perf_counter()
        if nested:
            result=dict(status="nested-restriction-unsupported",visited=0)
        else:
            result=routing.route(graph,start["startNodeId"],oid,ways,nodes)
        row["goals"].append(dict(osmType="node",osmId=oid,goalNodeId=oid,
            geometry=geometry,route=result,elapsedSeconds=time.perf_counter()-t,missionEligible=False))
    return dict(row,status="probes-completed")


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    p.add_argument("output",type=Path)
    a=p.parse_args()
    root=a.root.resolve(strict=True)
    if not a.output.is_absolute():
        raise ValueError("absolute output path required")
    out=a.output.parent.resolve(strict=True)/a.output.name
    for path in (root,geo.REPO):
        geo.stage.separate(path,out)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    e=geo.evidence("entrance-contact")
    road=geo.evidence("road-variants")
    pts=geo.evidence("node-search")
    if e["roadReportSha256"]!=road["reportSha256"] or e["stagingSha256"]!=road["stagingSha256"] or pts["stagingSha256"]!=road["stagingSha256"]:
        raise ValueError("evidence chain mismatch")
    sp=geo.REPO/"data/keihan-3way/stations.json"
    if geo.stage.file_hash(sp)!=road["stationSha256"]:
        raise ValueError("station hash mismatch")
    all_stations=json.loads(sp.read_text(encoding="utf-8"))
    stations={s["id"]:s for s in all_stations}
    if len(all_stations)!=59 or len(stations)!=59 or not set(STATIONS)<=set(stations):
        raise ValueError("fixed stations mismatch")
    contacts=geo.read_rows(root,"entrance-contact-hints.jsonl",e["outputSha256"])
    if len(contacts)!=e["outputRows"] or any(r["missionEligible"] is not False for r in contacts):
        raise ValueError("contact rows mismatch")
    results=[]
    with ExitStack() as stack:
        def db(name,sha):
            return stack.enter_context(geo.read_db(geo.locate(root,name,sha),sha))
        src=db("staging.sqlite",road["stagingSha256"])
        points=db("node-search.sqlite",pts["sqliteSha256"])
        ways,nodes,nested=routing.restriction_members(src)
        for v in VARIANTS:
            sha=road["variants"][v]["sqliteSha256"]
            if sha!=e["variantSha256"][v]:
                raise ValueError("graph evidence mismatch")
            graph=db(v+".sqlite",sha)
            for sid in STATIONS:
                results.append(probe(graph,points,contacts,v,stations[sid],ways,nodes,nested))
    geo.locate(root,"entrance-contact-hints.jsonl",e["outputSha256"])
    if geo.stage.file_hash(sp)!=road["stationSha256"] or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    counts=Counter(g["route"]["status"] for row in results for g in row["goals"])
    reached={row["stationId"] for row in results if any(g["route"]["status"]=="research-path-found" for g in row["goals"])}
    report=dict(schema="phase5-fixed-route-probes-v1",head=head,stationSha256=road["stationSha256"],
        graphSha256=e["variantSha256"],stagingSha256=road["stagingSha256"],pointSha256=pts["sqliteSha256"],
        contactSha256=e["outputSha256"],stationIds=list(STATIONS),variantIds=list(VARIANTS),radiusM=RADIUS,
        maxGoalsPerStationVariant=GOALS,maxVisitedVertices=routing.MAX_VISITS,maxDistanceM=routing.MAX_DISTANCE_M,
        assumedWalkMps=routing.WALK_MPS,nestedRestrictionIds=len(nested),excludedRestrictionWays=len(ways),
        excludedRestrictionNodes=len(nodes),routeStatusCounts=dict(counts),stationsWithResearchPath=sorted(reached),
        cases=results,status="diagnostics-only",missionEligible=False,license="ODbL-1.0",attribution=e["attribution"],
        limitations=["station proximity does not establish station membership or entrance ownership",
            "start is exact adjacent graph node, not entrance-to-station route; no connector inferred",
            "goals are first three exact graph POI nodes in spherical radius order, not snapped",
            "undirected restricted trial topology; no traversal permission or real travel-time guarantee",
            "no path or missing data is retained; no positive-path or F5 pass claim"])
    with out.open("x",encoding="utf-8") as stream:
        json.dump(report,stream,ensure_ascii=False,indent=2)
        stream.write("\n")
    print(json.dumps({k:v for k,v in report.items() if k!="cases"},ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
