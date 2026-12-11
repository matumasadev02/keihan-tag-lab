"""Diagnose baseline fragmentation; excluded-way contacts are not safe bridges."""
from collections import Counter
import importlib.util
import json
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
ACCEPTED={"default-foot-trial","explicit-foot-trial"}


def diagnose(src,graph):
    cc=foot.Components()
    for u,v in graph.execute("SELECT u,v FROM edge ORDER BY way_id,ordinal"):
        cc.link(u,v)
    if len(cc.parent)!=graph.execute("SELECT count(*) FROM vertex").fetchone()[0]:
        raise ValueError("vertex count mismatch")
    distribution=Counter()
    for size in cc.size.values():
        key="2-9" if size<10 else "10-99" if size<100 else "100-999" if size<1000 else "1000-9999" if size<10000 else "10000+"
        distribution[key]+=1
    roots={n:cc.root(n) for n in cc.parent}
    contact={}
    for oid,status in graph.execute("SELECT way_id,status FROM way_classification ORDER BY way_id"):
        if status in ACCEPTED:
            continue
        row=src.execute("SELECT tags_json,node_refs_json FROM way WHERE id=?",(oid,)).fetchone()
        if row is None:
            raise ValueError("missing classified way")
        tags,refs=json.loads(row[0]),json.loads(row[1])
        key=(status,tags.get("highway",""))
        counts=contact.setdefault(key,Counter())
        count=len({roots[n] for n in refs if n in roots})
        counts["ways"]+=1
        counts["multiple-component-contacts" if count>1 else "one-component-contact" if count==1 else "no-component-contact"]+=1
    return dict(vertices=len(roots),components=len(cc.size),
        largestComponentVertices=max(cc.size.values(),default=0),
        componentSizeDistribution=dict(distribution),
        largestComponents=sorted(cc.size.values(),reverse=True)[:20],
        excludedWayContacts=[dict(status=k,highway=h,**dict(v)) for (k,h),v in sorted(contact.items())])


def main():
    if len(sys.argv)!=4:
        raise SystemExit("usage: python3 -B foot-fragmentation.py ABSOLUTE_STAGING_DIR ABSOLUTE_FOOT_DIR NEW_ABSOLUTE_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b,c=map(Path,sys.argv[1:])
    if not all(p.is_absolute() for p in (a,b,c)):
        raise ValueError("absolute paths required")
    src=a.resolve(strict=True)
    base=b.resolve(strict=True)
    out=c.parent.resolve(strict=True)/c.name
    paths=(repo,src,base,out)
    for i,x in enumerate(paths):
        for y in paths[i+1:]:
            stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("new output directory and 1 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    e=json.loads((repo/"experiments/phase5-geodata/foot-topology-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    sp=stage.read_regular(src,"staging.sqlite")
    sr=stage.read_regular(src,"staging-report.json")
    gp=stage.read_regular(base,"foot-topology.sqlite")
    gr=stage.read_regular(base,"foot-topology-report.json")
    def verify():
        for p,sha in ((sp,e["stagingSha256"]),(sr,e["stagingReportSha256"]),(gp,e["sqliteSha256"])):
            if stage.file_hash(p)!=sha:
                raise ValueError("fixed input mismatch")
        if gp.stat().st_size!=e["sqliteBytes"]:
            raise ValueError("graph size mismatch")
        report=json.loads(gr.read_text(encoding="utf-8"))
        if any(report.get(k)!=v for k,v in e.items() if k!="evidenceBasis"):
            raise ValueError("graph report mismatch")
        for p in (sp,gp):
            for suffix in ("-wal","-shm","-journal"):
                side=Path(str(p)+suffix)
                if side.exists() or side.is_symlink():
                    raise ValueError("input sidecar")
        return stage.file_hash(gr)
    report_sha=verify()
    db=sqlite3.connect(sp.as_uri()+"?mode=ro",uri=True)
    graph=sqlite3.connect(gp.as_uri()+"?mode=ro",uri=True)
    try:
        db.execute("PRAGMA query_only=ON")
        graph.execute("PRAGMA query_only=ON")
        result=diagnose(db,graph)
        if any(result[k]!=e[k] for k in ("vertices","components","largestComponentVertices")):
            raise ValueError("baseline component mismatch")
        if graph.execute("SELECT count(*) FROM edge").fetchone()[0]!=e["segmentStatusCounts"]["candidate-stored"]:
            raise ValueError("baseline edge mismatch")
        if dict(graph.execute("SELECT status,count(*) FROM way_classification GROUP BY status"))!=e["wayStatusCounts"]:
            raise ValueError("baseline way mismatch")
        if sum(x["ways"] for x in result["excludedWayContacts"])!=sum(v for k,v in e["wayStatusCounts"].items() if k not in ACCEPTED):
            raise ValueError("excluded way count mismatch")
    finally:
        db.close()
        graph.close()
    if verify()!=report_sha:
        raise ValueError("input changed")
    out.mkdir(mode=0o700)
    report=dict(schema="phase5-foot-fragmentation-v1",head=head,stagingSha256=e["stagingSha256"],
        footTopologySha256=e["sqliteSha256"],footReportSha256=report_sha,
        license="ODbL-1.0",attribution=e["attribution"],status="diagnostics-only",missionEligible=False,
        **result,elapsedSeconds=round(time.monotonic()-start,3),peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        limitations=["excluded-way contacts only; no traversal, reopening or connectivity gain assumed",
                     "component contacts can span nonadjacent refs, barriers, or outside boundary",
                     "accepted-way segment exclusions, station access and restriction relations need separate analysis"])
    with (out/"fragmentation-report.json").open("x",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(report,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
