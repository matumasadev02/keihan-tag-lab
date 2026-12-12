"""Repeat ten frozen baseline semantic/spatial/route requests on one loaded snapshot."""
import argparse
from collections import Counter
from contextlib import ExitStack
import hashlib
import importlib.util
import json
from pathlib import Path
import resource
import time

BASE=Path(__file__).resolve().parent
def load(name):
    spec=importlib.util.spec_from_file_location(name,BASE/(name+".py"))
    m=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m
rq=load("geodata-route-query")
bench=load("geodata-semantic-benchmark")
geo=rq.geo
STATIONS=["jr_kyoto","jr_takatsuki","jr_osaka"]
REPEATS=3

def plan(sid):
    art={"tag":{"key":"tourism","value":"artwork"}}
    seat={"tag":{"key":"amenity","value":"bench"}}
    empty={"tag":{"key":"keihan_tag_lab:benchmark_control","value":"never_assumed_present"}}
    out=[]
    def add(name,kind,filters,variant=None,policy=None):
        q=dict(queryId=name,snapshotId=sid,scope="all" if kind=="semantic" else
            dict(stationIds=STATIONS[:],radiusM=1000),limit=20,filters=filters)
        if kind=="route":
            q["route"]=dict(variant=variant,startPolicy=policy,maxDistanceM=5000,maxVisitedVertices=50000)
        out.append((kind,q))
    add("all-artwork","semantic",art)
    add("all-class","semantic",{"classQid":"Q838948"})
    add("all-commemoration","semantic",{"commemoratesQid":"Q1119956"})
    add("near-artwork","spatial",art)
    add("near-name","spatial",{"name":"京都"})
    add("near-empty","spatial",empty)
    add("route-confirmed","route",art,"B3","confirmed-only")
    add("route-artwork","route",art,"B3","adjacent-hint-research-only")
    add("route-bench-b2","route",seat,"B2","adjacent-hint-research-only")
    add("route-bench-b3","route",seat,"B3","adjacent-hint-research-only")
    return out

def metrics(kind,result):
    if kind=="semantic":
        return dict(scanned=result["scanned"],matches=result["totalMatches"],returned=result["returned"])
    gs=result["groups"]
    out=dict(scanned=sum(g["scanned"] for g in gs),matches=sum(g["semanticMatches" if kind=="route" else "totalMatches"] for g in gs),
             returned=sum(len(g["results"]) for g in gs))
    if kind=="route":
        statuses=Counter()
        for g in gs:
            statuses.update(g["routeStatusCounts"])
        out.update(untestedMatches=sum(g["untestedMatches"] for g in gs),routeStatusCounts=dict(statuses),
                   routeCalls=sum("visited" in row for g in gs for row in g["results"]),
                   visitedVertices=sum(row.get("visited",0) for g in gs for row in g["results"]))
    return out

def measure(run,requests,clock=time.perf_counter):
    rows=[]
    for kind,q in requests:
        hashes=set()
        seconds=[]
        for _ in range(REPEATS):
            t=clock()
            result=run(kind,q)
            seconds.append(clock()-t)
            if result["status"]!="research-only" or result["missionEligible"] is not False:
                raise ValueError("invalid search scope")
            hashes.add(hashlib.sha256(json.dumps(result,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest())
        if len(hashes)!=1:
            raise ValueError("nondeterministic result")
        rows.append(dict(kind=kind,query=q,seconds=seconds,p95Seconds=bench.percentile95(seconds),
                         resultSha256=next(iter(hashes)),metrics=metrics(kind,result)))
    return rows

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
    t=time.perf_counter()
    fixed=rq.snapshot()
    sid=hashlib.sha256(json.dumps(fixed,sort_keys=True,separators=(",",":")).encode()).hexdigest()
    sp=geo.REPO/"data/keihan-3way/stations.json"
    if geo.stage.file_hash(sp)!=fixed["stations"]:
        raise ValueError("station hash mismatch")
    raw=json.loads(sp.read_text(encoding="utf-8"))
    stations={s["id"]:s for s in raw}
    if len(raw)!=59 or len(stations)!=59:
        raise ValueError("fixed station count")
    attrs,states,adj=geo.attributes(root)
    contacts=geo.read_rows(root,"entrance-contact-hints.jsonl",fixed["contact"])
    if len(contacts)!=geo.evidence("entrance-contact")["outputRows"] or any(r["missionEligible"] is not False for r in contacts):
        raise ValueError("contact scope mismatch")
    with ExitStack() as stack:
        def db(name,key):
            return stack.enter_context(geo.read_db(geo.locate(root,name,fixed[key]),fixed[key]))
        points=db("node-search.sqlite","points")
        areas=db("poi-area.sqlite","areas")
        src=db("staging.sqlite","staging")
        graphs={v:db(v+".sqlite",v) for v in ("B2","B3")}
        ways,nodes,nested=rq.routing.restriction_members(src)
        startup=time.perf_counter()-t
        def run(kind,q):
            if kind=="semantic":
                return rq.semantic.search(geo.all_candidates(points,areas),attrs,states,adj,q)
            if kind=="spatial":
                return rq.spatial.search(points,attrs,states,adj,stations,q)
            return rq.search(points,graphs[q["route"]["variant"]],attrs,states,adj,stations,contacts,ways,nodes,nested,q)
        records=measure(run,plan(sid))
        t=time.perf_counter()
    for name,key in (("attribute-candidates.jsonl","initialAttributes"),("target-attribute-candidates.jsonl","additionalAttributes"),("entrance-contact-hints.jsonl","contact")):
        geo.locate(root,name,fixed[key])
    if geo.stage.file_hash(sp)!=fixed["stations"] or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    samples=[s for r in records for s in r["seconds"]]
    by_kind={k:bench.percentile95([s for r in records if r["kind"]==k for s in r["seconds"]]) for k in ("semantic","spatial","route")}
    p95=bench.percentile95(samples)
    result=dict(schema="phase5-integrated-search-benchmark-v1",head=head,snapshotId=sid,inputSha256=fixed,
        queryCount=len(records),repeats=REPEATS,measurementCount=len(samples),startupSeconds=startup,shutdownSeconds=time.perf_counter()-t,
        queryP95Seconds=p95,p95ByKind=by_kind,provisionalTargetSeconds=2,baselineTargetMet=p95<=2,
        peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,nestedRestrictionIds=len(nested),queries=records,
        status="diagnostics-only",missionEligible=False,
        limitations=["baseline semantic/spatial/B2/B3 route requests; no overlay or B3E yet",
            "query search and result assembly timed; startup/shutdown and result hashing excluded",
            "route calls count returned rows with a route-search visited field; no route guarantee",
            "no discarded warmups; 30 measurements are not a full integrated build or F7 pass"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in result.items() if k!="queries"},ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
