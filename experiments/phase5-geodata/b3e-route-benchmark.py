"""Repeat actual B3E round-trip searches, separate from baseline request benchmark."""
import argparse
from collections import Counter
from contextlib import ExitStack
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import resource
import time

def load(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+".py"))
    m=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m
probe=load("b3e-station-poi-probes")
bench=load("geodata-semantic-benchmark")
geo=probe.geo
routing=probe.routing
REPORT_SHA="1817fb0516618a18cb4ee76d03ff3481f2bd86caa7865120a2b4a26382591918"
HEAD="2ff9fc7702fb1b02dcf1533ff87c5375061c2e8c"
REPEATS=3

def plan(report):
    rows=[]
    for c in report["cases"]:
        for p in c["pairs"]:
            if p["missionEligible"] is not False or p["stationOwnership"]!="unknown":
                raise ValueError("research scope mismatch")
            rows.append((c["stationId"],p))
    rows.sort(key=lambda x:(x[0],x[1]["startNodeId"],x[1]["goalNodeId"]))
    keys=[(sid,p["startNodeId"],p["goalNodeId"]) for sid,p in rows]
    if len(rows)!=33 or len(set(keys))!=33:
        raise ValueError("fixed pair count mismatch")
    # Include each observed station/outcome stratum first, then deterministic
    # endpoint order. Never discard the distance-limit and disconnected cases.
    seen=set()
    chosen=[]
    for sid,p in rows:
        key=(sid,p["outbound"]["status"],p["returnRoute"]["status"])
        if key not in seen:
            seen.add(key)
            chosen.append((sid,p))
    if len(chosen)>10:
        raise ValueError("too many strata for fixed suite")
    for row in rows:
        if len(chosen)==10:
            break
        if row not in chosen:
            chosen.append(row)
    return chosen

def expected(p):
    return {k:p[k] for k in ("outbound","returnRoute","roundTripResearchPath","missionEligible")}

def measure(run,requests,clock=time.perf_counter):
    records=[]
    for sid,p in requests:
        samples=[]
        hashes=set()
        for _ in range(REPEATS):
            t=clock()
            result=run(p["startNodeId"],p["goalNodeId"])
            samples.append(clock()-t)
            if result!=expected(p):
                raise ValueError("route result differs from fixed prior report")
            hashes.add(hashlib.sha256(json.dumps(result,sort_keys=True,separators=(",",":")).encode()).hexdigest())
        if len(hashes)!=1:
            raise ValueError("nondeterministic route result")
        records.append(dict(stationId=sid,startNodeId=p["startNodeId"],goalNodeId=p["goalNodeId"],
            seconds=samples,p95Seconds=bench.percentile95(samples),resultSha256=next(iter(hashes)),
            outboundStatus=result["outbound"]["status"],returnStatus=result["returnRoute"]["status"],
            visitedVertices=sum(result[k]["visited"] for k in ("outbound","returnRoute")),
            routeCallsPerRepeat=2,missionEligible=False))
    return records

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("prior_report",type=Path)
    p.add_argument("entrance_graph",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    a=p.parse_args()
    inputs=(a.prior_report,a.entrance_graph)
    if not all(x.is_absolute() for x in (*inputs,a.output,a.root)) or any(x.resolve(strict=True)!=x for x in inputs):
        raise ValueError("absolute nonsymlink inputs required")
    root=a.root.resolve(strict=True)
    out=a.output.parent.resolve(strict=True)/a.output.name
    for x in (root,geo.REPO,*inputs):
        geo.stage.separate(x,out)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    geo.stage.run_git(geo.REPO,"merge-base","--is-ancestor",HEAD,head)
    t=time.perf_counter()
    if a.prior_report.stat().st_size!=175714 or geo.stage.file_hash(a.prior_report)!=REPORT_SHA:
        raise ValueError("fixed prior report mismatch")
    old=json.loads(a.prior_report.read_text(encoding="utf-8"))
    road=geo.evidence("road-variants")
    pts=geo.evidence("node-search")
    fixed=dict(staging=road["stagingSha256"],stations=road["stationSha256"],points=pts["sqliteSha256"],
               B3=road["variants"]["B3"]["sqliteSha256"],B3E=probe.E_SHA)
    if (old["schema"]!="phase5-b3e-station-poi-probes-v1" or old["head"]!=HEAD or old["inputSha256"]!=fixed
        or old["missionEligible"] is not False or old["pairCount"]!=33 or old["directionCount"]!=66
        or old["roundTripPathCount"]!=11 or old["nestedRestrictionIds"]!=0
        or old["maxDistanceM"]!=routing.MAX_DISTANCE_M or old["maxVisitedVertices"]!=routing.MAX_VISITS):
        raise ValueError("fixed prior scope mismatch")
    requests=plan(old)
    with ExitStack() as stack:
        src=stack.enter_context(geo.read_db(geo.locate(root,"staging.sqlite",fixed["staging"]),fixed["staging"]))
        graph=stack.enter_context(geo.read_db(a.entrance_graph,probe.E_SHA))
        ways,nodes,nested=routing.restriction_members(src)
        if nested:
            raise ValueError("prior restriction mismatch")
        startup=time.perf_counter()-t
        records=measure(lambda a,b:probe.pair(graph,a,b,ways,nodes,nested),requests)
        t=time.perf_counter()
    if geo.stage.file_hash(a.prior_report)!=REPORT_SHA or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    samples=[s for r in records for s in r["seconds"]]
    p95=bench.percentile95(samples)
    result=dict(schema="phase5-b3e-route-benchmark-v1",head=head,priorReportSha256=REPORT_SHA,
        inputSha256=fixed,queryCount=len(records),repeats=REPEATS,measurementCount=len(samples),
        actualDirectionCalls=len(samples)*2,visitedVertices=sum(r["visitedVertices"]*REPEATS for r in records),
        directionStatusCounts=dict(Counter(r[k] for r in records for k in ("outboundStatus","returnStatus"))),
        startupSeconds=startup,shutdownSeconds=time.perf_counter()-t,queryP95Seconds=p95,
        peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,provisionalTargetSeconds=2,
        roundTripComponentTargetMet=p95<=2,queries=records,missionEligible=False,status="diagnostics-only",
        limitations=["fixed prior endpoints including parking, negative mission controls only",
                     "each measured request performs both directions with original bounds, compares full previous results",
                     "route component only; semantic/observation filtering, integrated candidate generation and hashing excluded",
                     "not a full F7 pass; neither station ownership nor real travel permission confirmed"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in result.items() if k!="queries"},ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
