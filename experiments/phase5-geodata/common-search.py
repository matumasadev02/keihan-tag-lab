"""Bounded research semantic/spatial/observation-route query on one loaded snapshot."""
import argparse
from collections import Counter
from contextlib import ExitStack
import hashlib
import importlib.util
import itertools
import json
import math
from pathlib import Path
import resource
import time

spec=importlib.util.spec_from_file_location("loaded",Path(__file__).with_name("overlay-b3e-loaded-benchmark.py"))
loaded=importlib.util.module_from_spec(spec)
spec.loader.exec_module(loaded)
geo=loaded.geo
semantic=loaded.semantic
spatial=loaded.spatial
probe=loaded.probe
CAP=20

def observation_index(report):
    if (report["schema"]!="phase5-observation-point-probes-v1" or report["head"]!=loaded.HEAD
        or report["missionEligible"] is not False or report["publicProposal"] is not None):
        raise ValueError("fixed observation scope")
    starts,options,pairs={},{},{}
    for case in report["stationCases"]:
        sid=case["stationId"]
        if sid in starts or case["missionEligible"] is not False:
            raise ValueError("duplicate or eligible station case")
        starts[sid]=sorted({p["startNodeId"] for p in case["pairs"]})
        for row in case["selected"]:
            key=(sid,row["poiNodeId"])
            if key in options or row["missionEligible"] is not False or row["stationId"]!=sid:
                raise ValueError("observation identity")
            first=next((o for o in row["options"] if o["status"]=="no-mapped-way-conflict-found"),None)
            if first is not None:
                if first["missionEligible"] is not False or first["visibilityStatus"]!="unknown" or first["permissionStatus"]!="unknown":
                    raise ValueError("observation evidence scope")
                options[key]=first["observationNodeId"]
        for p in case["pairs"]:
            key=(sid,p["poiNodeId"],p["startNodeId"])
            if (key in pairs or p["missionEligible"] is not False or p["stationOwnership"]!="unknown"
                or p["visibilityStatus"]!="unknown" or p["permissionStatus"]!="unknown"
                or options.get(key[:2])!=p["observationNodeId"]):
                raise ValueError("pair evidence mismatch")
            pairs[key]=p
    return starts,options,pairs

def attach(row,sid,rt,index,route_pair):
    starts,options,pairs=index
    result=dict(row,stationOwnership="unknown",visibilityStatus="unknown",permissionStatus="unknown",
        routeStatus="unknown-connection",routeReason="station-ownership-unconfirmed",routePairs=[],
        actualDirectionCalls=0,missionEligible=False)
    if rt["startPolicy"]=="confirmed-only":
        return result
    if row["osmType"]!="node" or (sid,row["osmId"]) not in options:
        return dict(result,routeReason="no-fixed-observation-evidence")
    if sid not in starts or not starts[sid]:
        return dict(result,routeReason="no-recorded-start")
    goal=options[sid,row["osmId"]]
    records=[];calls=0
    for start in starts[sid]:
        p=pairs.get((sid,row["osmId"],start))
        if p is None:
            records.append(dict(startNodeId=start,status="untested",missionEligible=False))
            continue
        actual=route_pair(start,goal)
        if actual!={k:p[k] for k in ("outbound","returnRoute","roundTripResearchPath","missionEligible")}:
            raise ValueError("fixed route evidence mismatch")
        calls+=sum(actual[k]["status"]!="nested-restriction-unsupported" for k in ("outbound","returnRoute"))
        duration=None
        if actual["roundTripResearchPath"]:
            duration=sum(actual[k]["assumedWalkSeconds"] for k in ("outbound","returnRoute"))
            status="within-walk-bound" if duration<=rt["maxRoundTripSeconds"] else "walk-time-bound-exceeded"
        else:
            status="no-roundtrip-research-path"
        records.append(dict(startNodeId=start,status=status,roundTripWalkSeconds=duration,**actual))
    any_ok=any(r["status"]=="within-walk-bound" for r in records)
    incomplete=any(r["status"]=="untested" for r in records)
    status="some-recorded-start-within-bound" if any_ok else "unknown-or-incomplete" if incomplete else "no-recorded-start-within-bound"
    return dict(result,routeStatus=status,routeReason="fixed-observation-evidence-only",observationNodeId=goal,
                routePairs=records,actualDirectionCalls=calls,
                allRecordedStartsWithinBound=all(r["status"]=="within-walk-bound" for r in records))

def area_box(station,radius):
    lon,lat=station["lng"],station["lat"]
    if not (-80<lat<80 and -180<lon<180 and 0<radius<=5000):
        raise ValueError("local area bounds")
    d=math.degrees(radius/6371008.8)
    w=d/math.cos(math.radians(abs(lat)+d))
    if not -180<lon-w<=lon+w<180:
        raise ValueError("longitude wrap unsupported")
    return [lon-w,lat-d,lon+w,lat+d]

def intersects(a,b):
    return a[0]<=b[2] and b[0]<=a[2] and a[1]<=b[3] and b[1]<=a[3]

def area_candidates(cache,box):
    for k,n,tags,geometry in cache:
        if k not in ("w","r") or "bbox" not in geometry:
            continue
        b=geometry["bbox"]
        if (len(b)!=4 or not all(type(v) in (int,float) and math.isfinite(v) for v in b)
            or not -180<=b[0]<=b[2]<=180 or not -90<=b[1]<=b[3]<=90):
            raise ValueError("invalid area bbox")
        if intersects(b,box):
            yield k,n,tags,geometry

def validate_query_path(path,out):
    if path is None:
        return None
    if not path.is_absolute() or path.resolve(strict=True)!=path or not path.is_file():
        raise ValueError("absolute nonsymlink query file required")
    geo.stage.separate(path,out)
    return geo.stage.file_hash(path)

def validate(query,stations,snapshot):
    if not isinstance(query,dict) or query.get("snapshotId")!=snapshot:
        raise ValueError("snapshot mismatch")
    scope=query.get("scope")
    if isinstance(scope,dict) and "geometry" in scope:
        if "route" in query or scope["geometry"]!="area-bbox":
            raise ValueError("area bbox does not support routing")
        base=dict(query,scope={k:v for k,v in scope.items() if k!="geometry"})
        spatial.validate(base,stations)
        return "area-bbox",base,None
    if "route" not in query:
        if query.get("scope")=="all":
            semantic.validate(query)
            return "semantic",query,None
        spatial.validate(query,stations)
        return "spatial",query,None
    base={k:v for k,v in query.items() if k!="route"}
    _,ids,_=spatial.validate(base,stations)
    rt=query["route"]
    if (len(ids)>3 or query["limit"]>CAP or not isinstance(rt,dict)
        or set(rt)!={"startPolicy","maxRoundTripSeconds"}
        or rt["startPolicy"] not in ("confirmed-only","recorded-hint-research-only")
        or type(rt["maxRoundTripSeconds"]) is not int or not 1<=rt["maxRoundTripSeconds"]<=3600):
        raise ValueError("bounded route query")
    return "route",base,rt

class Search:
    def __init__(self,points,cache,overlay_ids,attrs,states,adj,stations,index,route_pair,snapshot):
        self.points,self.cache,self.overlay_ids=points,cache,overlay_ids
        self.attrs,self.states,self.adj=attrs,states,adj
        self.stations,self.index,self.route_pair,self.snapshot=stations,index,route_pair,snapshot

    def run(self,q):
        mode,base,rt=validate(q,self.stations,self.snapshot)
        if mode=="semantic":
            result=semantic.search(iter(self.cache),self.attrs,self.states,self.adj,q)
            for row in result["results"]:
                if row["osmType"]=="way" and ("w",row["osmId"]) in self.overlay_ids:
                    row.update(candidateSource="fixed-area-overlay",routeStatus="unknown-connection")
            return result
        if mode=="area-bbox":
            groups=[]
            request=dict(base,scope="all")
            for sid in sorted(base["scope"]["stationIds"]):
                box=area_box(self.stations[sid],base["scope"]["radiusM"])
                result=semantic.search(area_candidates(self.cache,box),self.attrs,self.states,self.adj,request)
                result.pop("query")
                result["limitations"]=["bbox overlap with conservative station search rectangle only; actual polygon intersection, distance and access unknown"]
                for row in result["results"]:
                    if (row["osmType"]=="way" and ("w",row["osmId"]) in self.overlay_ids):
                        row["candidateSource"]="fixed-area-overlay"
                    row.update(routeStatus="unknown-connection",distanceM=None,spatialStatus="bbox-overlap-hint")
                groups.append(dict(stationId=sid,searchBbox=box,**result))
            return dict(query=q,groups=groups,status="research-only",missionEligible=False,publicProposal=None,
                limitations=["rectangle overlap candidates only; radius is used to construct a conservative search rectangle",
                    "no actual polygon distance, containment or route endpoint; unknown attributes retained"])
        if mode=="spatial":
            return spatial.search(self.points,self.attrs,self.states,self.adj,self.stations,q)
        groups=[]
        for sid in sorted(base["scope"]["stationIds"]):
            station=self.stations[sid]
            match=semantic.search(geo.near_points(self.points,station["lng"],station["lat"],base["scope"]["radiusM"]),
                self.attrs,self.states,self.adj,dict(base,scope="all",limit=CAP),
                sort_key=lambda r:(r["geometry"]["straightLineDistanceM"],r["osmType"],r["osmId"]))
            rows=[attach(row,sid,rt,self.index,self.route_pair) for row in match["results"]]
            groups.append(dict(stationId=sid,scanned=match["scanned"],semanticMatches=match["totalMatches"],
                semanticStatusCounts=match["statusCounts"],evaluated=len(rows),untestedMatches=match["totalMatches"]-len(rows),
                routeStatusCounts=dict(Counter(r["routeStatus"] for r in rows)),
                actualDirectionCalls=sum(r["actualDirectionCalls"] for r in rows),
                resultTruncated=match["resultTruncated"] or len(rows)>base["limit"],results=rows[:base["limit"]],
                missionEligible=False))
        return dict(query=q,groups=groups,status="research-only",missionEligible=False,publicProposal=None,
            limitations=["point radius only; areas not used as route endpoints",
                "at most 20 semantic matches per station by spherical distance; remaining matches untested",
                "only fixed observation evidence and recorded entrance hints; no proximity connectors or ownership confirmation",
                "walk bound excludes station access and dwell; neither visibility nor permission is established"])

def suite(sid,observations):
    # Preserve previous eight semantic/spatial requests; new route requests use
    # attribute search, not a selected ID as the destination.
    old=loaded.requests(sid,observations)
    out=[q for k,q in old if k!="route"]
    def route(name,filters,stations,policy="recorded-hint-research-only"):
        return dict(queryId=name,snapshotId=sid,scope=dict(stationIds=stations,radiusM=1000),
            limit=20,filters=filters,route=dict(startPolicy=policy,maxRoundTripSeconds=600))
    for station,row,_ in observations:
        out.append(route("route-name-"+station,{"name":row["name"]},[station]))
    out.extend([route("route-artwork",{"tag":{"key":"tourism","value":"artwork"}},loaded.STATIONS),
        route("route-confirmed",{"tag":{"key":"tourism","value":"artwork"}},loaded.STATIONS,"confirmed-only"),
        route("route-empty",{"tag":{"key":"keihan_tag_lab:benchmark_control","value":"never_assumed_present"}},loaded.STATIONS)])
    return out

def coverage_suite(sid):
    def q(name,filters,scope="all"):
        return dict(queryId=name,snapshotId=sid,scope=scope,limit=20,filters=filters)
    scope=dict(stationIds=loaded.STATIONS,radiusM=5000,geometry="area-bbox")
    return [q("coverage-class-Q860861",{"classQid":"Q860861"}),
        q("coverage-memorial",{"commemoratesQid":"Q1119956"}),
        q("coverage-depicts-control",{"depictsQid":"Q1119956"}),
        q("coverage-area-castle",{"tag":{"key":"historic","value":"castle"}},scope),
        q("coverage-area-name",{"name":"京都"},scope),
        q("coverage-area-empty",{"tag":{"key":"keihan_tag_lab:benchmark_control","value":"never_assumed_present"}},scope)]

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for n in ("observation","overlay","graph","output"):
        p.add_argument(n,type=Path)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    group=p.add_mutually_exclusive_group(required=True)
    group.add_argument("--query",type=Path)
    group.add_argument("--suite",action="store_true")
    group.add_argument("--coverage-suite",action="store_true")
    a=p.parse_args()
    inputs=(a.observation,a.overlay,a.graph)
    if not all(x.is_absolute() for x in (*inputs,a.output,a.root)) or any(x.resolve(strict=True)!=x for x in inputs):
        raise ValueError("absolute nonsymlink paths")
    root=a.root.resolve(strict=True)
    out=a.output.parent.resolve(strict=True)/a.output.name
    for x in (root,geo.REPO,*inputs):
        geo.stage.separate(x,out)
    query_sha=validate_query_path(a.query,out)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    geo.stage.run_git(geo.REPO,"merge-base","--is-ancestor",loaded.HEAD,head)
    start=time.perf_counter()
    def verify():
        for path,digest in zip(inputs,(loaded.OBS_SHA,loaded.overlay_query.OVERLAY_SHA,probe.E_SHA)):
            if geo.stage.file_hash(path)!=digest:
                raise ValueError("fixed input hash")
    verify()
    report=json.loads(a.observation.read_text(encoding="utf-8"))
    raw=json.loads(a.overlay.read_text(encoding="utf-8"))
    overlay=loaded.overlay_query.extract(raw)
    fixed=dict(loaded.base.rq.snapshot(),B3E=probe.E_SHA,overlay=loaded.overlay_query.OVERLAY_SHA,observation=loaded.OBS_SHA)
    if (report["inputSha256"]!=dict(loaded.base.rq.snapshot(),B3E=probe.E_SHA)
        or len(raw["rows"])!=102 or len(overlay)!=56 or raw["baselineAreaSha256"]!=fixed["areas"]
        or raw["schema"]!="phase5-bounded-area-overlay-v1" or raw["missionEligible"] is not False):
        raise ValueError("snapshot mismatch")
    sid=hashlib.sha256(json.dumps(fixed,sort_keys=True,separators=(",",":")).encode()).hexdigest()
    sp=geo.REPO/"data/keihan-3way/stations.json"
    if geo.stage.file_hash(sp)!=fixed["stations"]:
        raise ValueError("station hash")
    stations={s["id"]:s for s in json.loads(sp.read_text(encoding="utf-8"))}
    if len(stations)!=59:
        raise ValueError("fixed station count")
    attrs,states,adj=geo.attributes(root)
    index=observation_index(report)
    queries=(suite(sid,loaded.pairs(report)) if a.suite else coverage_suite(sid) if a.coverage_suite
             else [json.loads(a.query.read_text(encoding="utf-8"))])
    with ExitStack() as stack:
        def db(name,key):
            return stack.enter_context(geo.read_db(geo.locate(root,name,fixed[key]),fixed[key]))
        points=db("node-search.sqlite","points")
        areas=db("poi-area.sqlite","areas")
        src=db("staging.sqlite","staging")
        graph=stack.enter_context(geo.read_db(a.graph,probe.E_SHA))
        ways,nodes,nested=probe.routing.restriction_members(src)
        ids={(k,n) for k,n,_,_ in overlay}
        if any(areas.execute("SELECT 1 FROM area_candidate WHERE kind=? AND osm_id=?",(k,n)).fetchone() for k,n in ids):
            raise ValueError("overlay duplicate")
        t=time.perf_counter()
        cache=tuple(itertools.chain(geo.all_candidates(points,areas),overlay))
        if len(cache)!=139501 or len({(k,n) for k,n,_,_ in cache})!=len(cache):
            raise ValueError("fixed cache count or duplicate")
        cache_seconds=time.perf_counter()-t
        search=Search(points,cache,ids,attrs,states,adj,stations,index,lambda a,b:probe.pair(graph,a,b,ways,nodes,nested),sid)
        startup=time.perf_counter()-start
        rows=[]
        for q in queries:
            mode,_,_=validate(q,stations,sid)
            times=[];hashes=set()
            for _ in range(3 if a.suite or a.coverage_suite else 1):
                t=time.perf_counter()
                result=search.run(q)
                times.append(time.perf_counter()-t)
                hashes.add(hashlib.sha256(json.dumps(result,sort_keys=True,separators=(",",":"),ensure_ascii=False).encode()).hexdigest())
                if result["missionEligible"] is not False:
                    raise ValueError("research-only result")
            if len(hashes)!=1:
                raise ValueError("nondeterministic results")
            rows.append(dict(mode=mode,seconds=times,resultSha256=next(iter(hashes)),result=result))
        t=time.perf_counter()
    verify()
    if validate_query_path(a.query,out)!=query_sha:
        raise ValueError("query input changed")
    for name,key in (("attribute-candidates.jsonl","initialAttributes"),("target-attribute-candidates.jsonl","additionalAttributes")):
        geo.locate(root,name,fixed[key])
    if geo.stage.file_hash(sp)!=fixed["stations"] or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    samples=[s for r in rows for s in r["seconds"]]
    result=dict(schema="phase5-common-search-v1",head=head,snapshotId=sid,inputSha256=fixed,
        queryCount=len(rows),measurementCount=len(samples),queryFileSha256=query_sha,queryP95Seconds=loaded.base.bench.percentile95(samples),
        startupSeconds=startup,cacheBuildSeconds=cache_seconds,cacheRowCount=len(cache),shutdownSeconds=time.perf_counter()-t,
        peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,queries=rows,missionEligible=False,publicProposal=None,
        limitations=["bounded common search, not general observation evidence acquisition or integrated DB build",
            "new suite workload differs from frozen prior 11 requests; do not treat p95 as direct speedup comparison",
            "area bbox overlap is an optional coarse candidate mode, not exact geometry distance or route; no live issuance or F6/F7 completion"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in result.items() if k!="queries"},ensure_ascii=False,indent=2))
if __name__=="__main__":
    main()
