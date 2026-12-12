"""Controlled comparison of decoded candidate caching, one arm per process."""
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
PRIOR_SHA="48104ffa81f04b1d6b58856dcd2f4fb2c2ed7ac225d16868c03d2685a7e97add"
PRIOR_HEAD="2838966bd774d31942a2ec8d4e400349fc082b97"

def result_hash(result):
    return hashlib.sha256(json.dumps(result,sort_keys=True,separators=(",",":"),ensure_ascii=False).encode()).hexdigest()

def verify_prior(prior, fixed, suite, sid):
    if (prior["schema"]!="phase5-overlay-b3e-loaded-benchmark-v1" or prior["head"]!=PRIOR_HEAD
        or prior["inputSha256"]!=fixed or prior["snapshotId"]!=sid or prior["missionEligible"] is not False
        or prior["queryCount"]!=11 or prior["measurementCount"]!=33 or prior["actualDirectionCalls"]!=18
        or [(row["kind"],row["query"]) for row in prior["queries"]]!=suite):
        raise ValueError("fixed prior scope")
    return {row["query"]["queryId"]:row["resultSha256"] for row in prior["queries"]}

def candidate_cache(factory):
    rows=tuple(factory())
    ids={(k,n) for k,n,_,_ in rows}
    if len(ids)!=len(rows):
        raise ValueError("duplicate cache identity")
    return rows

def profile_semantic(factory, search, q):
    # Separate diagnostic run; iterator instrumentation is outside timed samples.
    read_seconds=0.0
    def measured():
        nonlocal read_seconds
        it=iter(factory())
        while True:
            t=time.perf_counter()
            try: row=next(it)
            except StopIteration:
                read_seconds+=time.perf_counter()-t
                break
            read_seconds+=time.perf_counter()-t
            yield row
    t=time.perf_counter()
    result=search(measured(),q)
    total=time.perf_counter()-t
    return dict(queryId=q["queryId"],iteratorSeconds=read_seconds,totalSeconds=total,
                otherSeconds=max(0,total-read_seconds),resultSha256=result_hash(result))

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
    p.add_argument("prior",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--mode",choices=("baseline","cached"),required=True)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    a=p.parse_args()
    paths=(a.observation,a.overlay,a.graph,a.prior)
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
        for path,digest in zip(paths,(OBS_SHA,overlay_query.OVERLAY_SHA,probe.E_SHA,PRIOR_SHA)):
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
    suite=requests(sid,observations)
    expected_hashes=verify_prior(json.loads(a.prior.read_text(encoding="utf-8")),fixed,suite,sid)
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
        def factory():
            return itertools.chain(geo.all_candidates(points,areas),areas_overlay)
        t=time.perf_counter()
        cache=candidate_cache(factory) if a.mode=="cached" else None
        cache_seconds=time.perf_counter()-t if cache is not None else 0
        if cache is not None and len(cache)!=139501:
            raise ValueError("fixed cache count")
        def source():
            return iter(cache) if cache is not None else factory()
        startup=time.perf_counter()-start
        def semantic_result(candidates,q):
            result=semantic.search(candidates,attrs,states,adj,q)
            for row in result["results"]:
                if row["osmType"]=="way" and ("w",row["osmId"]) in ids:
                    row.update(candidateSource="fixed-area-overlay",routeStatus="unknown-connection")
            return result
        def run(kind,q):
            if kind=="semantic":
                return semantic_result(source(),q)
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
        for kind,q in suite:
            samples=[]; hashes=set()
            for _ in range(3):
                t=time.perf_counter()
                result=run(kind,q)
                samples.append(time.perf_counter()-t)
                if result["missionEligible"] is not False or result["status"]!="research-only":
                    raise ValueError("scope mismatch")
                hashes.add(result_hash(result))
            if hashes!={expected_hashes[q["queryId"]]}:
                raise ValueError("result differs from fixed prior")
            metrics=base.metrics(kind,result) if kind!="route" else dict(routeCalls=2,visitedVertices=sum(result["route"][k]["visited"] for k in ("outbound","returnRoute")),
                directionStatus=[result["route"][k]["status"] for k in ("outbound","returnRoute")])
            rows.append(dict(kind=kind,query=q,seconds=samples,resultSha256=next(iter(hashes)),metrics=metrics))
        measured_rss=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        profiles=[profile_semantic(source,semantic_result,q) for k,q in suite if k=="semantic"]
        if any(p["resultSha256"]!=expected_hashes[p["queryId"]] for p in profiles):
            raise ValueError("profile result mismatch")
        t=time.perf_counter()
    verify()
    for name,key in (("attribute-candidates.jsonl","initialAttributes"),("target-attribute-candidates.jsonl","additionalAttributes")):
        geo.locate(root,name,fixed[key])
    if geo.stage.file_hash(sp)!=fixed["stations"] or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    samples=[s for row in rows for s in row["seconds"]]
    p95=base.bench.percentile95(samples)
    result=dict(schema="phase5-semantic-cache-benchmark-v1",head=head,mode=a.mode,priorSha256=PRIOR_SHA,cacheBuildSeconds=cache_seconds,cacheRowCount=len(cache) if cache is not None else 0,measurementPeakRssKiB=measured_rss,semanticProfiles=profiles,snapshotId=sid,inputSha256=fixed,queryCount=len(rows),measurementCount=len(samples),
        startupSeconds=startup,shutdownSeconds=time.perf_counter()-t,queryP95Seconds=p95,
        p95ByKind={k:base.bench.percentile95([s for row in rows if row["kind"]==k for s in row["seconds"]]) for k in ("semantic","spatial","route")},
        peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        actualDirectionCalls=sum(row["metrics"]["routeCalls"]*3 for row in rows if row["kind"]=="route"),
        loadedSuiteTargetMet=p95<=2,queries=rows,missionEligible=False,
        limitations=["one arm per process; same 11 fixed queries and result hashes as prior; no result caching",
          "profile iterator includes DB read and JSON decoding together; otherSeconds includes semantic evaluation and result assembly/sort; instrumentation overhead not in main samples",
          "cache build included in startup; peak RSS includes diagnostic runs; no persistent index or DB size change",
          "route replay uses fixed landmark identity and recorded observation vertex, not general search-selected destinations",
          "no integrated DB build, no live eligibility or F7 completion"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in result.items() if k!="queries"},ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
