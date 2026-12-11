"""Four research-only road classes, with station proximity diagnostics."""
from collections import Counter, defaultdict
import importlib.util
import json
import math
from pathlib import Path
import resource
import shutil
import sqlite3
import sys
import time

spec=importlib.util.spec_from_file_location("foot",Path(__file__).with_name("foot-topology.py"))
foot=importlib.util.module_from_spec(spec)
spec.loader.exec_module(foot)
stage=foot.stage
VARIANTS=("A","B1","B2","B3")
ENTRANCE_VALUES=("subway_entrance","train_station_entrance")
RADII=(100,250,500)
CELL=0.01


def classify(tags,variant):
    if variant not in VARIANTS:
        raise ValueError("unknown variant")
    allowed=foot.TRIAL
    if (variant in ("B2","B3") or
        variant=="B1" and tags.get("foot") in foot.FOOT_OK):
        allowed=allowed|{"unclassified"}
    if variant=="B3":
        allowed=allowed|{"tertiary"}
    return foot.way_class(tags,allowed)


def cell(x,y):
    return math.floor(x/CELL),math.floor(y/CELL)


def station_cells(stations):
    index=defaultdict(list)
    for s in stations:
        x,y=s["lng"],s["lat"]
        if not (-180<x<180 and -80<y<80):
            raise ValueError("unsupported station coordinates")
        delta=math.degrees(500/foot.search.RADIUS_M)
        width=delta/math.cos(math.radians(abs(y)+delta))
        a,b=cell(x-width,y-delta)
        c,d=cell(x+width,y+delta)
        for i in range(a,c+1):
            for j in range(b,d+1):
                index[i,j].append(s)
    return index


def station_metrics(src,graph,cc,stations):
    index=station_cells(stations)
    rows={s["id"]:{r:{"vertices":0,"roots":set(),"largest":False} for r in RADII} for s in stations}
    entrances={s["id"]:[] for s in stations}
    largest=max(cc.size.values(),default=0)
    for n,x,y in graph.execute("SELECT node_id,lon,lat FROM vertex"):
        for s in index.get(cell(x,y),()):
            dist=foot.search.distance_m(x,y,s["lng"],s["lat"])
            if dist>500:
                continue
            root=cc.root(n)
            for r in RADII:
                if dist<=r:
                    z=rows[s["id"]][r]
                    z["vertices"]+=1
                    z["roots"].add(root)
                    z["largest"]|=cc.size[root]==largest
    for n,x,y,v in src.execute("""SELECT n.id,n.lon,n.lat,t.value
        FROM search_tag t JOIN node n ON t.kind='n' AND n.id=t.object_id
        WHERE t.key='railway' AND t.value IN ('subway_entrance','train_station_entrance')
        AND n.inside_boundary=1 ORDER BY n.id"""):
        for s in index.get(cell(x,y),()):
            dist=foot.search.distance_m(x,y,s["lng"],s["lat"])
            if dist<=500:
                entrances[s["id"]].append(dict(nodeId=n,railway=v,
                    distanceM=round(dist,3),sharedGraphNode=n in cc.parent))
    result=[]
    for s in sorted(stations,key=lambda s:s["id"]):
        sid=s["id"]
        result.append(dict(stationId=sid,proximity={str(r):dict(vertices=z["vertices"],
            components=len(z["roots"]),touchesLargestComponent=z["largest"]) for r,z in rows[sid].items()},
            railwayTaggedNodesWithin500m=entrances[sid]))
    return result


def run_variant(src,dst,variant,stations):
    cc=foot.Components()
    result=foot.build(src,dst,classifier=lambda tags:classify(tags,variant),components=cc)
    result["stations"]=station_metrics(src,dst,cc,stations)
    result["largestComponentFraction"]=result["largestComponentVertices"]/max(1,result["vertices"])
    return result


def main():
    if len(sys.argv)!=3:
        raise SystemExit("usage: python3 -B foot-road-variants.py ABSOLUTE_STAGING_DIR NEW_ABSOLUTE_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b=map(Path,sys.argv[1:])
    if not a.is_absolute() or not b.is_absolute():
        raise ValueError("absolute paths required")
    src=a.resolve(strict=True)
    out=b.parent.resolve(strict=True)/b.name
    for x,y in ((repo,src),(repo,out),(src,out)):
        stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<2*1024**3:
        raise ValueError("new output directory and 2 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    base=repo/"experiments/phase5-geodata"
    e=json.loads((base/"foot-topology-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    acq=json.loads((base/"acquisition-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    sp=stage.read_regular(src,"staging.sqlite")
    sr=stage.read_regular(src,"staging-report.json")
    stationpath=repo/"data/keihan-3way/stations.json"
    def verify():
        if stage.file_hash(sp)!=e["stagingSha256"] or stage.file_hash(sr)!=e["stagingReportSha256"] or stage.file_hash(stationpath)!=acq["source"]["stationSha256"]:
            raise ValueError("fixed input mismatch")
        for suffix in ("-wal","-shm","-journal"):
            p=Path(str(sp)+suffix)
            if p.exists() or p.is_symlink():
                raise ValueError("source sidecar")
    verify()
    stations=json.loads(stationpath.read_text(encoding="utf-8"))
    if len(stations)!=59 or len({s["id"] for s in stations})!=59:
        raise ValueError("expected fixed 59 stations")
    out.mkdir(mode=0o700)
    db=sqlite3.connect(sp.as_uri()+"?mode=ro",uri=True)
    results={}
    try:
        db.execute("PRAGMA query_only=ON")
        for v in VARIANTS:
            t=time.monotonic()
            print("[variant "+v+"]",file=sys.stderr,flush=True)
            output=out/(v+".sqlite")
            dst=sqlite3.connect(output)
            try:
                result=run_variant(db,dst,v,stations)
                if v=="A":
                    for k in ("wayStatusCounts","segmentStatusCounts","vertices","components","largestComponentVertices","stagedRestrictionRelations"):
                        if result[k]!=e[k]:
                            raise ValueError("baseline differs: "+k)
                elif (result["vertices"]<results[prev]["vertices"] or
                      result["segmentStatusCounts"].get("candidate-stored",0)<results[prev]["segmentStatusCounts"].get("candidate-stored",0) or
                      result["largestComponentVertices"]<results[prev]["largestComponentVertices"]):
                    raise ValueError("nonmonotonic aggregate counts")
                meta=dict(schema="phase5-foot-road-variant-v1",head=head,variant=v,stagingSha256=e["stagingSha256"],
                    stationSha256=acq["source"]["stationSha256"],license="ODbL-1.0",attribution=e["attribution"],
                    status="trial-topology-only",missionEligible=False)
                dst.executemany("INSERT INTO metadata VALUES (?,?)",[(k,stage.compact(value)) for k,value in meta.items()])
                dst.commit()
                if dst.execute("PRAGMA quick_check").fetchall()!=[("ok",)] or dst.execute("PRAGMA foreign_key_check").fetchall():
                    raise ValueError("database integrity failure")
            finally:
                dst.close()
            result.update(sqliteSha256=stage.file_hash(output),sqliteBytes=output.stat().st_size,
                          elapsedSeconds=round(time.monotonic()-t,3))
            results[v]=result
            prev=v
    finally:
        db.close()
    verify()
    report=dict(schema="phase5-foot-road-variants-v1",head=head,stagingSha256=e["stagingSha256"],
        stationSha256=acq["source"]["stationSha256"],license="ODbL-1.0",attribution=e["attribution"],
        status="diagnostics-only",missionEligible=False,variants=results,
        elapsedSeconds=round(time.monotonic()-start,3),peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        limitations=["only road class varies; existing access, node, direction and structure exclusions retained",
                     "undirected trial topology; restriction relations not applied",
                     "station representative coordinate proximity and railway tagged node contacts are not entrance matching or access",
                     "no inferred edges, route, travel time or mission eligibility"])
    with (out/"road-variants-report.json").open("x",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(report,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
