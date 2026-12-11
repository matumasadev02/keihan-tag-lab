"""Restricted entrance-tag comparison, not station membership or legal routing."""
from collections import Counter
from contextlib import closing
import importlib.util
import json
from pathlib import Path
import resource
import shutil
import sqlite3
import sys
import time

spec=importlib.util.spec_from_file_location("roads",Path(__file__).with_name("foot-road-variants.py"))
roads=importlib.util.module_from_spec(spec)
spec.loader.exec_module(roads)
foot=roads.foot
stage=foot.stage
VARIANTS=("B2","B3")
ENTRANCE={"subway_entrance","train_station_entrance"}


def predicate(allowed):
    def accept(oid,tags):
        if foot.node_allowed(tags):
            return True
        if oid not in allowed or tags.get("railway") not in ENTRANCE:
            return False
        other=dict(tags)
        del other["railway"]
        return foot.node_allowed(other)
    return accept


def check_subset(old,new,allowed):
    sql="SELECT way_id,ordinal,u,v,distance_m,mission_eligible FROM edge ORDER BY way_id,ordinal"
    older=iter(old.execute(sql))
    prev=next(older,None)
    added=0
    for row in new.execute(sql):
        if prev is not None and row[:2]==prev[:2]:
            if row!=prev:
                raise ValueError("old edge changed")
            prev=next(older,None)
        else:
            if prev is not None and prev[:2]<row[:2]:
                raise ValueError("old edge missing")
            if not (row[2] in allowed or row[3] in allowed):
                raise ValueError("new edge does not touch allowed entrance")
            added+=1
    if prev is not None:
        raise ValueError("old edge missing")
    return added


def build(src,dst,old,variant,allowed,stations):
    cc=foot.Components()
    result=foot.build(src,dst,classifier=lambda tags:roads.classify(tags,variant),
                      components=cc,node_classifier=predicate(allowed))
    result["addedEdges"]=check_subset(old,dst,allowed)
    result["admittedCandidateNodes"]=sum(i in cc.parent for i in allowed)
    result["stations"]=roads.station_metrics(src,dst,cc,stations)
    result["largestComponentFraction"]=result["largestComponentVertices"]/max(1,result["vertices"])
    return result


def main():
    if len(sys.argv)!=5:
        raise SystemExit("usage: python3 -B foot-entrance-variants.py ABS_STAGE_DIR ABS_ROAD_DIR ABS_CONTACT_DIR NEW_ABS_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b,c,d=map(Path,sys.argv[1:])
    if not all(p.is_absolute() for p in (a,b,c,d)):
        raise ValueError("absolute paths required")
    a,b,c=(p.resolve(strict=True) for p in (a,b,c))
    out=d.parent.resolve(strict=True)/d.name
    dirs=(repo,a,b,c,out)
    for i,x in enumerate(dirs):
        for y in dirs[i+1:]:
            stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<2*1024**3:
        raise ValueError("new output directory and 2 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    base=repo/"experiments/phase5-geodata"
    def evidence(name):
        return json.loads((base/name).read_text(encoding="utf-8"))
    e=evidence("road-variants-evidence-2026-12-11.json")
    ce=evidence("entrance-contact-evidence-2026-12-11.json")
    se=evidence("foot-topology-evidence-2026-12-11.json")
    if ce["roadReportSha256"]!=e["reportSha256"] or ce["stagingSha256"]!=e["stagingSha256"]:
        raise ValueError("evidence chain mismatch")
    for ev in (e,ce):
        stage.run_git(repo,"merge-base","--is-ancestor",ev["head"],head)
    sp=stage.read_regular(a,"staging.sqlite")
    sr=stage.read_regular(a,"staging-report.json")
    rp=stage.read_regular(b,"road-variants-report.json")
    cp=stage.read_regular(c,"entrance-contact-hints.jsonl")
    cr=stage.read_regular(c,"entrance-contact-report.json")
    stationpath=repo/"data/keihan-3way/stations.json"
    paths={v:stage.read_regular(b,v+".sqlite") for v in VARIANTS}
    def verify():
        checks=[(sp,e["stagingSha256"]),(sr,se["stagingReportSha256"]),(rp,e["reportSha256"]),
                (cp,ce["outputSha256"]),(cr,ce["reportSha256"]),(stationpath,e["stationSha256"])]
        for v,p in paths.items():
            if ce["variantSha256"][v]!=e["variants"][v]["sqliteSha256"]:
                raise ValueError("variant evidence mismatch")
            checks.append((p,ce["variantSha256"][v]))
        for p,h in checks:
            if stage.file_hash(p)!=h:
                raise ValueError("fixed input mismatch: "+p.name)
        for p in (sp,*paths.values()):
            for suffix in ("-wal","-shm","-journal"):
                side=Path(str(p)+suffix)
                if side.exists() or side.is_symlink():
                    raise ValueError("input sidecar")
    verify()
    stations=json.loads(stationpath.read_text(encoding="utf-8"))
    if len(stations)!=59 or len({s["id"] for s in stations})!=59:
        raise ValueError("station count mismatch")
    with cp.open(encoding="utf-8") as f:
        rows=[json.loads(line) for line in f]
    if len(rows)!=ce["outputRows"] or any(r["missionEligible"] is not False or r["variant"] not in VARIANTS for r in rows):
        raise ValueError("contact rows mismatch")
    allowed={}
    for v in VARIANTS:
        group=[r for r in rows if r["variant"]==v]
        if len({r["nodeId"] for r in group})!=len(group) or dict(Counter(r["status"] for r in group))!=ce["variants"][v]["statusCounts"]:
            raise ValueError("contact counts mismatch")
        selected=[r for r in group if r["status"]=="adjacent-graph-contact-hint"]
        if any(r["railway"] not in ENTRANCE or r["passesNodeTrialWithoutRailwayTag"] is not True for r in selected):
            raise ValueError("invalid selected hint")
        allowed[v]={r["nodeId"] for r in selected}
    out.mkdir(mode=0o700)
    results={}
    with closing(sqlite3.connect(sp.as_uri()+"?mode=ro",uri=True)) as src:
        src.execute("PRAGMA query_only=ON")
        for v in VARIANTS:
            t=time.monotonic()
            output=out/(v+"E.sqlite")
            with closing(sqlite3.connect(paths[v].as_uri()+"?mode=ro",uri=True)) as old, closing(sqlite3.connect(output)) as dst:
                old.execute("PRAGMA query_only=ON")
                result=build(src,dst,old,v,allowed[v],stations)
                base_result=e["variants"][v]
                if result["wayStatusCounts"]!=base_result["wayStatusCounts"] or result["vertices"]<base_result["vertices"] or result["largestComponentVertices"]<base_result["largestComponentVertices"] or result["segmentStatusCounts"]["candidate-stored"]!=base_result["segmentStatusCounts"]["candidate-stored"]+result["addedEdges"]:
                    raise ValueError("baseline comparison mismatch")
                meta=dict(schema="phase5-foot-entrance-variant-v1",head=head,variant=v+"E",
                    baselineSha256=ce["variantSha256"][v],contactSha256=ce["outputSha256"],
                    stagingSha256=e["stagingSha256"],license="ODbL-1.0",
                    attribution=e["attribution"],missionEligible=False,status="trial-topology-only")
                dst.executemany("INSERT INTO metadata VALUES (?,?)",[(k,stage.compact(val)) for k,val in meta.items()])
                dst.commit()
                if dst.execute("PRAGMA quick_check").fetchall()!=[("ok",)] or dst.execute("PRAGMA foreign_key_check").fetchall():
                    raise ValueError("database integrity failure")
            results[v+"E"]=dict(**result,selectedEntranceHints=len(allowed[v]),
                sqliteSha256=stage.file_hash(output),sqliteBytes=output.stat().st_size,elapsedSeconds=round(time.monotonic()-t,3))
    verify()
    report=dict(schema="phase5-foot-entrance-variants-v1",head=head,stagingSha256=e["stagingSha256"],
        baselineReportSha256=e["reportSha256"],contactReportSha256=ce["reportSha256"],
        license="ODbL-1.0",attribution=e["attribution"],status="diagnostics-only",missionEligible=False,
        variants=results,elapsedSeconds=round(time.monotonic()-start,3),
        peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        limitations=["only fixed adjacent-contact hints may bypass the railway tag check",
                     "all other baseline conditions and shared node identity retained",
                     "existing edges checked for exact preservation; no proximity edges",
                     "entrance ownership, fare gates, restrictions and legal traversal unverified"])
    with (out/"entrance-variants-report.json").open("x",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(report,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
