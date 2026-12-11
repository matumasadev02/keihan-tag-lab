"""Inspect entrance-tagged nodes on existing ways; do not create connectors."""
from collections import Counter, defaultdict
import importlib.util
import json
from pathlib import Path
import shutil
import sqlite3
import sys
import time

spec=importlib.util.spec_from_file_location("foot",Path(__file__).with_name("foot-topology.py"))
foot=importlib.util.module_from_spec(spec)
spec.loader.exec_module(foot)
stage=foot.stage
ACCEPTED={"explicit-foot-trial","default-foot-trial"}
ENTRANCE={"subway_entrance","train_station_entrance"}
VARIANTS=("B2","B3")


def inspect(src,graphs,station_rows):
    ids=sorted({x["nodeId"] for s in station_rows for x in s["railwayTaggedNodesWithin500m"]})
    station_ids={i:set() for i in ids}
    for s in station_rows:
        for x in s["railwayTaggedNodesWithin500m"]:
            station_ids[x["nodeId"]].add(s["stationId"])
    source=foot.node_rows(src,ids)
    if set(source)!=set(ids) or any(not row[2] or row[3].get("railway") not in ENTRANCE for row in source.values()):
        raise ValueError("invalid entrance identity")
    contacts={i:[] for i in ids}
    for way,refs_raw in src.execute("""SELECT w.id,w.node_refs_json FROM search_tag t
        JOIN way w ON t.kind='w' AND t.object_id=w.id WHERE t.key='highway' ORDER BY w.id"""):
        refs=json.loads(refs_raw)
        for j,i in enumerate(refs):
            if i not in contacts:
                continue
            neighbours=[]
            if j:
                neighbours.append(refs[j-1])
            if j+1<len(refs):
                neighbours.append(refs[j+1])
            contacts[i].append((way,j,sorted(set(neighbours))))
    rows=[]
    metrics={}
    for v,graph in graphs.items():
        totals=Counter()
        station_contact=set()
        for i in ids:
            found=[]
            other_tags=dict(source[i][3])
            del other_tags["railway"]
            admissible_without_railway=foot.node_allowed(other_tags)
            for way,j,neighbours in contacts[i]:
                q=graph.execute("SELECT status FROM way_classification WHERE way_id=?",(way,)).fetchone()
                if q is None:
                    raise ValueError("missing way classification")
                status=q[0]
                neighbours_present=[n for n in neighbours if graph.execute(
                    "SELECT 1 FROM vertex WHERE node_id=?",(n,)).fetchone()]
                found.append(dict(wayId=way,ordinal=j,wayStatus=status,adjacentNodeIds=neighbours,
                    adjacentGraphNodeIds=neighbours_present))
            accepted=[x for x in found if x["wayStatus"] in ACCEPTED]
            touching=any(x["adjacentGraphNodeIds"] for x in accepted)
            status=("no-highway-way" if not found else "no-accepted-way" if not accepted else
                "no-adjacent-graph-node" if not touching else
                "other-node-exclusion" if not admissible_without_railway else "adjacent-graph-contact-hint")
            totals[status]+=1
            if status=="adjacent-graph-contact-hint":
                station_contact.update(station_ids[i])
            rows.append(dict(variant=v,nodeId=i,stationCandidates=sorted(station_ids[i]),
                railway=source[i][3]["railway"],passesNodeTrialWithoutRailwayTag=admissible_without_railway,
                wayContacts=found,status=status,missionEligible=False))
        metrics[v]=dict(statusCounts=dict(totals),stationCandidatesWithContactHint=len(station_contact))
    return rows,metrics


def main():
    if len(sys.argv)!=4:
        raise SystemExit("usage: python3 -B entrance-way-contacts.py ABS_STAGE_DIR ABS_VARIANTS_DIR NEW_ABS_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b,c=map(Path,sys.argv[1:])
    if not all(p.is_absolute() for p in (a,b,c)):
        raise ValueError("absolute paths required")
    a,b=a.resolve(strict=True),b.resolve(strict=True)
    out=c.parent.resolve(strict=True)/c.name
    for x,y in ((repo,a),(repo,b),(repo,out),(a,b),(a,out),(b,out)):
        stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("new output directory and 1 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    base=repo/"experiments/phase5-geodata"
    e=json.loads((base/"road-variants-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    se=json.loads((base/"foot-topology-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    sp=stage.read_regular(a,"staging.sqlite")
    sr=stage.read_regular(a,"staging-report.json")
    rp=stage.read_regular(b,"road-variants-report.json")
    paths={v:stage.read_regular(b,v+".sqlite") for v in VARIANTS}
    def verify():
        if stage.file_hash(sp)!=e["stagingSha256"] or stage.file_hash(sr)!=se["stagingReportSha256"]:
            raise ValueError("staging mismatch")
        if rp.stat().st_size!=e["reportBytes"] or stage.file_hash(rp)!=e["reportSha256"]:
            raise ValueError("fixed road report mismatch")
        for v,p in paths.items():
            ev=e["variants"][v]
            if p.stat().st_size!=ev["sqliteBytes"] or stage.file_hash(p)!=ev["sqliteSha256"]:
                raise ValueError("variant hash mismatch")
        for p in (sp,*paths.values()):
            for suffix in ("-wal","-shm","-journal"):
                side=Path(str(p)+suffix)
                if side.exists() or side.is_symlink():
                    raise ValueError("source sidecar")
    verify()
    report=json.loads(rp.read_text(encoding="utf-8"))
    station_rows=report["variants"]["B2"]["stations"]
    if len(station_rows)!=59 or len({s["stationId"] for s in station_rows})!=59:
        raise ValueError("station coverage mismatch")
    for v in VARIANTS:
        rows=report["variants"][v]["stations"]
        if [(s["stationId"],s["railwayTaggedNodesWithin500m"]) for s in rows]!=[
            (s["stationId"],s["railwayTaggedNodesWithin500m"]) for s in station_rows]:
            raise ValueError("entrance candidates differ")
    db=sqlite3.connect(sp.as_uri()+"?mode=ro",uri=True)
    graphs={v:sqlite3.connect(p.as_uri()+"?mode=ro",uri=True) for v,p in paths.items()}
    try:
        for d in (db,*graphs.values()):
            d.execute("PRAGMA query_only=ON")
        rows,metrics=inspect(db,graphs,station_rows)
        for v in VARIANTS:
            if sum(metrics[v]["statusCounts"].values())!=e["variants"][v]["uniqueEntranceNodes"]:
                raise ValueError("entrance count mismatch")
    finally:
        db.close()
        for d in graphs.values():
            d.close()
    verify()
    out.mkdir(mode=0o700)
    output=out/"entrance-contact-hints.jsonl"
    with output.open("x",encoding="utf-8") as f:
        for row in rows:
            f.write(stage.compact(row)+"\n")
    result=dict(schema="phase5-entrance-way-contacts-v1",head=head,stagingSha256=e["stagingSha256"],
        roadReportSha256=e["reportSha256"],variantSha256={v:e["variants"][v]["sqliteSha256"] for v in VARIANTS},
        license="ODbL-1.0",attribution=e["attribution"],status="diagnostics-only",missionEligible=False,
        variants=metrics,outputRows=len(rows),outputSha256=stage.file_hash(output),
        outputBytes=output.stat().st_size,elapsedSeconds=round(time.monotonic()-start,3),
        limitations=["station candidates are proximity only, not entrance ownership",
                     "adjacent graph contacts do not establish a traversable connection",
                     "railway tag is ignored for a diagnostic predicate only; no graph modification",
                     "restrictions, direction, level, fare gates, permission and mission eligibility unverified"])
    with (out/"entrance-contact-report.json").open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
