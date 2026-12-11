"""Fixed semantic query benchmark. No route benchmark or mission eligibility."""
import argparse
from contextlib import ExitStack
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import resource
import time

spec=importlib.util.spec_from_file_location("semantic",Path(__file__).with_name("geodata-semantic-query.py"))
semantic=importlib.util.module_from_spec(spec)
spec.loader.exec_module(semantic)
geo=semantic.geo
REPEATS=3
SUITE=(
    ("artwork-tag",{"tag":{"key":"tourism","value":"artwork"}}),
    ("museum-tag",{"tag":{"key":"tourism","value":"museum"}}),
    ("historic-tag",{"tag":{"key":"historic","value":"monument"}}),
    ("ryoma-name",{"name":"龍馬"}),
    ("kyoto-name",{"name":"京都"}),
    ("class-q838948",{"classQid":"Q838948"}),
    ("class-q860861",{"classQid":"Q860861"}),
    ("depicts-q5",{"depictsQid":"Q5"}),
    ("commemorates-q5",{"commemoratesQid":"Q5"}),
    ("empty-control",{"tag":{"key":"keihan_tag_lab:benchmark_control","value":"never_assumed_present"}}),
)


def percentile95(values):
    if not values:
        raise ValueError("no measurements")
    return sorted(values)[math.ceil(.95*len(values))-1]


def run_queries(run,snapshot_id,suite=SUITE,repeats=REPEATS,clock=time.perf_counter):
    records=[]
    for name,filters in suite:
        q=dict(queryId=name,snapshotId=snapshot_id,scope="all",limit=20,filters=filters)
        hashes=set()
        samples=[]
        for i in range(repeats):
            t=clock()
            result=run(q)
            elapsed=clock()-t
            if result["status"]!="research-only" or result["missionEligible"] is not False:
                raise ValueError("invalid result scope")
            h=hashlib.sha256(json.dumps(result,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()
            hashes.add(h)
            samples.append(elapsed)
        if len(hashes)!=1:
            raise ValueError("nondeterministic result")
        records.append(dict(query=q,seconds=samples,p95Seconds=percentile95(samples),
            totalMatches=result["totalMatches"],statusCounts=result["statusCounts"],
            returned=result["returned"],resultSha256=h,resultTruncated=result["resultTruncated"]))
    return records


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    p.add_argument("output",type=Path)
    a=p.parse_args()
    if not a.output.is_absolute():
        raise ValueError("absolute output required")
    out=a.output.parent.resolve(strict=True)/a.output.name
    geo.stage.separate(geo.REPO,out)
    if out.exists() or out.is_symlink():
        raise ValueError("new output required")
    root=a.root.resolve(strict=True)
    t=time.perf_counter()
    if geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    fixed=semantic.snapshot()
    sid=hashlib.sha256(json.dumps(fixed,sort_keys=True,separators=(",",":")).encode()).hexdigest()
    attrs,states,adj=geo.attributes(root)
    with ExitStack() as stack:
        points=stack.enter_context(geo.read_db(geo.locate(root,"node-search.sqlite",fixed["points"]),fixed["points"]))
        areas=stack.enter_context(geo.read_db(geo.locate(root,"poi-area.sqlite",fixed["areas"]),fixed["areas"]))
        startup=time.perf_counter()-t
        records=run_queries(lambda q:semantic.search(geo.all_candidates(points,areas),attrs,states,adj,q),sid)
        t=time.perf_counter()
    for name,key in (("attribute-candidates.jsonl","initialAttributes"),("target-attribute-candidates.jsonl","additionalAttributes")):
        geo.locate(root,name,fixed[key])
    if geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("checkout changed")
    shutdown=time.perf_counter()-t
    samples=[s for record in records for s in record["seconds"]]
    p95=percentile95(samples)
    result=dict(schema="phase5-geodata-semantic-benchmark-v1",head=head,snapshotId=sid,inputSha256=fixed,
        queryCount=len(records),repeats=REPEATS,measurementCount=len(samples),startupSeconds=startup,
        shutdownSeconds=shutdown,queryP95Seconds=p95,peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        provisionalSemanticP95TargetSeconds=2,semanticP95TargetMet=p95<=2,
        queries=records,status="diagnostics-only",missionEligible=False,
        limitations=["Linux/WSL ru_maxrss in KiB; whole process peak",
            "query timing includes search and result assembly, not hashing or startup/shutdown",
            "first query may use cold filesystem caches; no warmup discarded",
            "QID probes and empty control are fixed requests, not claims about actual matches",
            "semantic slice only; no new DB construction, spatial/route benchmark or F7 pass claim"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in result.items() if k!="queries"},ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
