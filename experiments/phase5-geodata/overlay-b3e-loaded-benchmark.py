"""One loaded snapshot: overlay semantic, point spatial and fixed observation route replay.
Not a general semantic-to-route candidate generator or integrated DB build.
"""
import argparse
from contextlib import ExitStack
import hashlib
import itertools
import json
from pathlib import Path
import resource
import time
import importlib.util

def load(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+".py"))
    m=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m

base=load("integrated-search-benchmark")
overlay_query=load("overlay-semantic-query")
probe=load("b3e-station-poi-probes")
geo=base.geo
semantic=base.rq.semantic
spatial=base.rq.spatial
OBS_SHA="e6412cb880034c8de43413a5a5c22b376b1502f5cb2afa6459bfb63d4b7b307c"
HEAD="61e67deab9607f373777da93ec560187e695e7b9"
STATIONS=["kh_gion_shijo","kh_rokujizo","kh_uji"]

def pairs(report):
    if (report["schema"]!="phase5-observation-point-probes-v1" or report["head"]!=HEAD
        or report["missionEligible"] is not False or report["publicProposal"] is not None):
        raise ValueError("fixed observation scope")
    by={c["stationId"]:c for c in report["stationCases"]}
    if set(by)!=set(STATIONS) or len(report["stationCases"])!=3:
        raise ValueError("fixed station scope")
    selected=[]
    for sid in STATIONS:
        c=by[sid]
        # First selected landmark and lowest recorded start ID, irrespective of result.
        row=c["selected"][0]
        p=min((p for p in c["pairs"] if p["poiNodeId"]==row["poiNodeId"]),key=lambda x:x["startNodeId"])
        o=next(o for o in row["options"] if o["status"]=="no-mapped-way-conflict-found")
        if (p["missionEligible"] is not False or p["stationOwnership"]!="unknown"
            or p["observationNodeId"]!=o["observationNodeId"] or o["missionEligible"] is not False):
            raise ValueError("observation scope")
        selected.append((sid,row,p))
    return selected

def requests(sid,observations):
    art={"tag":{"key":"tourism","value":"artwork"}}
    empty={"tag":{"key":"keihan_tag_lab:benchmark_control","value":"never_assumed_present"}}
    def q(name,f,scope="all"):
        return dict(queryId=name,snapshotId=sid,scope=scope,limit=20,filters=f)
    suite=[("semantic",q("tag",art)),("semantic",q("overlay-castle",{"tag":{"key":"historic","value":"castle"}})),
        ("semantic",q("name",{"name":"京都"})),("semantic",q("class",{"classQid":"Q838948"})),
        ("semantic",q("depicts",{"depictsQid":"Q1119956"})),("semantic",q("commemorates",{"commemoratesQid":"Q1119956"})),
        ("spatial",q("multi-station",art,dict(stationIds=STATIONS,radiusM=1000))),
        ("spatial",q("empty",empty,dict(stationIds=STATIONS,radiusM=1000)))]
    for station,row,p in observations:
        suite.append(("route",q("observation-"+station,{"name":row["name"]})))
    return suite

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("observation",type=Path)
    p.add_argument("overlay",type=Path)
    p.add_argument("graph",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    a=p.parse_args()
    paths=(a.observation,a.overlay,a.graph)
    if not all(x.is_absolute() for x in (*paths,a.output,a.root)) or any(x.resolve(strict=True)!=x for x in paths):
        raise ValueError("absolute nonsymlink input required")
    root=a.root.resolve(strict=True)
    out=a.output.parent.resolve(strict=True)/a.output.name
    for x in (root,geo.REPO,*paths):
        geo.stage.separate(x,out)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    geo.stage.run_git(geo.REPO,"merge-base","--is-ancestor",HEAD,head)
    start=time.perf_counter()
    def verify():
        for path,digest in zip(paths,(OBS_SHA,overlay_query.OVERLAY_SHA,probe.E_SHA)):
            if geo.stage.file_hash(path)!=digest:
                raise ValueError("fixed input hash")
    verify()
    report=json.loads(a.observation.read_text(encoding="utf-8"))
    observations=pairs(report)
    raw=json.loads(a.overlay.read_text(encoding="utf-8"))
    areas_overlay=overlay_query.extract(raw)
    fixed=dict(base.rq.snapshot(),B3E=probe.E_SHA,overlay=overlay_query.OVERLAY_SHA,observation=OBS_SHA)
    if (len(raw["rows"])!=102 or len(areas_overlay)!=56 or raw["baselineAreaSha256"]!=fixed["areas"]
        or raw["schema"]!="phase5-bounded-area-overlay-v1" or raw["missionEligible"] is not False
        or report["inputSha256"]!=dict(base.rq.snapshot(),B3E=probe.E_SHA)):
        raise ValueError("snapshot mismatch")
    sid=hashlib.sha256(json.dumps(fixed,sort_keys=True,separators=(",",":")).encode()).hexdigest()
    sp=geo.REPO/"data/keihan-3way/stations.json"
    if geo.stage.file_hash(sp)!=fixed["stations"]:
        raise ValueError("station hash")
    stations={s["id"]:s for s in json.loads(sp.read_text(encoding="utf-8"))}
    if len(stations)!=59:
        raise ValueError("fixed board")
    attrs,states,adj=geo.attributes(root)
    with ExitStack() as stack:
        def db(name,key):
            return stack.enter_context(geo.read_db(geo.locate(root,name,fixed[key]),fixed[key]))
        points=db("node-search.sqlite","points")
        areas=db("poi-area.sqlite","areas")
        src=db("staging.sqlite","staging")
        graph=stack.enter_context(geo.read_db(a.graph,probe.E_SHA))
        ways,nodes,nested=probe.routing.restriction_members(src)
        ids={(k,n) for k,n,_,_ in areas_overlay}
        if any(areas.execute("SELECT 1 FROM area_candidate WHERE kind=? AND osm_id=?",(k,n)).fetchone() for k,n in ids):
            raise ValueError("overlay duplicate")
        startup=time.perf_counter()-start
        def run(kind,q):
            if kind=="semantic":
                result=semantic.search(itertools.chain(geo.all_candidates(points,areas),areas_overlay),attrs,states,adj,q)
                for row in result["results"]:
                    if row["osmType"]=="way" and ("w",row["osmId"]) in ids:
                        row.update(candidateSource="fixed-area-overlay",routeStatus="unknown-connection")
                return result
            if kind=="spatial":
                return spatial.search(points,attrs,states,adj,stations,q)
            station,row,p=next(x for x in observations if q["queryId"]=="observation-"+x[0])
            tags=src.execute("SELECT tags_json FROM node WHERE id=?",(row["poiNodeId"],)).fetchone()
            if tags is None:
                raise ValueError("missing fixed POI")
            status,filters,evidence,incomplete=semantic.evaluate(json.loads(tags[0]),attrs,states,adj,q["filters"])
            if status!=semantic.MATCH:
                raise ValueError("fixed name filter mismatch")
            actual=probe.pair(graph,p["startNodeId"],p["observationNodeId"],ways,nodes,nested)
            expected={k:p[k] for k in ("outbound","returnRoute","roundTripResearchPath","missionEligible")}
            if actual!=expected:
                raise ValueError("route replay mismatch")
            return dict(query=q,stationId=station,osmType="node",osmId=row["poiNodeId"],
                attributeStatus=status,filterStatus=filters,matchedBy=evidence,classificationIncomplete=incomplete,
                stationOwnership="unknown",permissionStatus="unknown",visibilityStatus="unknown",
                observationNodeId=p["observationNodeId"],route=actual,status="research-only",missionEligible=False)
        rows=[]
        for kind,q in requests(sid,observations):
            samples=[]; hashes=set()
            for _ in range(3):
                t=time.perf_counter()
                result=run(kind,q)
                samples.append(time.perf_counter()-t)
                if result["missionEligible"] is not False or result["status"]!="research-only":
                    raise ValueError("scope mismatch")
                hashes.add(hashlib.sha256(json.dumps(result,sort_keys=True,separators=(",",":"),ensure_ascii=False).encode()).hexdigest())
            if len(hashes)!=1:
                raise ValueError("nondeterministic result")
            metrics=base.metrics(kind,result) if kind!="route" else dict(routeCalls=2,visitedVertices=sum(result["route"][k]["visited"] for k in ("outbound","returnRoute")),
                directionStatus=[result["route"][k]["status"] for k in ("outbound","returnRoute")])
            rows.append(dict(kind=kind,query=q,seconds=samples,resultSha256=next(iter(hashes)),metrics=metrics))
        t=time.perf_counter()
    verify()
    for name,key in (("attribute-candidates.jsonl","initialAttributes"),("target-attribute-candidates.jsonl","additionalAttributes")):
        geo.locate(root,name,fixed[key])
    if geo.stage.file_hash(sp)!=fixed["stations"] or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    samples=[s for row in rows for s in row["seconds"]]
    p95=base.bench.percentile95(samples)
    result=dict(schema="phase5-overlay-b3e-loaded-benchmark-v1",head=head,snapshotId=sid,inputSha256=fixed,queryCount=len(rows),measurementCount=len(samples),
        startupSeconds=startup,shutdownSeconds=time.perf_counter()-t,queryP95Seconds=p95,
        p95ByKind={k:base.bench.percentile95([s for row in rows if row["kind"]==k for s in row["seconds"]]) for k in ("semantic","spatial","route")},
        peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        actualDirectionCalls=sum(row["metrics"]["routeCalls"]*3 for row in rows if row["kind"]=="route"),
        loadedSuiteTargetMet=p95<=2,queries=rows,missionEligible=False,
        limitations=["one loaded snapshot; overlay semantic only; point spatial excludes areas",
          "route replay uses fixed landmark identity and recorded observation vertex, not general search-selected destinations",
          "no integrated DB build, no live eligibility or F7 completion"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in result.items() if k!="queries"},ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
