"""Offline structural audit of POI way and multipolygon references.

Closed rings are NOT validated polygons. No access, centroid, routing or eligibility.
"""
from collections import Counter, defaultdict
import importlib.util
import json
from pathlib import Path
import resource
import shutil
import sqlite3
import sys
import time

spec=importlib.util.spec_from_file_location("stage",Path(__file__).with_name("stage-osm.py"))
stage=importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage)
MAX_REFS=100000


def way_refs(db, oid):
    row=db.execute("SELECT node_refs_json FROM way WHERE id=?",(oid,)).fetchone()
    if row is None:
        return "missing-way",[]
    refs=json.loads(row[0])
    if len(refs)>MAX_REFS:
        return "reference-limit",[]
    if len(refs)<2:
        return "too-few-nodes",refs
    # Chunk to remain within older SQLite variable limits.
    distinct=set(refs)
    present=set()
    ordered=sorted(distinct)
    for i in range(0,len(ordered),500):
        part=ordered[i:i+500]
        present.update(x[0] for x in db.execute(
            "SELECT id FROM node WHERE id IN ("+",".join("?" for _ in part)+")",part))
    if present!=distinct:
        return "missing-node",refs
    if any(a==b for a,b in zip(refs,refs[1:])):
        return "repeated-adjacent-node",refs
    if refs[0]!=refs[-1]:
        return "open",refs
    if len(refs)<4 or len(distinct)!=len(refs)-1:
        return "closed-degenerate-or-repeated",refs
    return "closed-ring-structural",refs


def assemble_rings(parts):
    """Conservative, unambiguous endpoint chaining by node ID, not proximity."""
    endpoints=defaultdict(list)
    rings=[]
    for i,refs in enumerate(parts):
        if refs[0]==refs[-1]:
            rings.append(refs)
        else:
            endpoints[refs[0]].append(i)
            endpoints[refs[-1]].append(i)
    if any(len(v)!=2 for v in endpoints.values()):
        return "unclosed-or-branching",[]
    unused={i for i,p in enumerate(parts) if p[0]!=p[-1]}
    for first in range(len(parts)):
        if first not in unused:
            continue
        unused.remove(first)
        ring=list(parts[first])
        while ring[-1]!=ring[0]:
            nxt=[i for i in endpoints[ring[-1]] if i in unused]
            if len(nxt)!=1:
                return "unclosed-or-branching",[]
            i=nxt[0]
            unused.remove(i)
            segment=parts[i]
            if segment[0]!=ring[-1]:
                segment=segment[::-1]
            ring.extend(segment[1:])
        rings.append(ring)
    seen=set()
    for ring in rings:
        nodes=set(ring[:-1])
        if len(ring)<4 or len(nodes)!=len(ring)-1 or seen.intersection(nodes):
            return "degenerate-or-shared-node",[]
        seen.update(nodes)
    return "rings-structural",rings


def relation_rings(db, oid, kind):
    if kind!="multipolygon":
        return "unsupported-relation-type",[],[]
    members=db.execute("SELECT member_kind,member_id,role FROM relation_member WHERE relation_id=? ORDER BY ordinal",(oid,)).fetchall()
    if not members or len(members)>MAX_REFS:
        return "empty-or-member-limit",[],[]
    # Nested relations, blank roles and auxiliary nodes are not inferred.
    if any(k!="w" or role not in ("inner","outer") for k,_,role in members):
        return "unsupported-member-or-role",[],[]
    if len({i for _,i,_ in members})!=len(members):
        return "duplicate-member",[],[]
    parts={"outer":[],"inner":[]}
    total=0
    for _,i,role in members:
        status,refs=way_refs(db,i)
        if status not in ("open","closed-ring-structural"):
            return "member-"+status,[],[]
        total+=len(refs)
        if total>MAX_REFS:
            return "reference-limit",[],[]
        parts[role].append(refs)
    if not parts["outer"]:
        return "no-outer",[],[]
    outer,n=assemble_rings(parts["outer"])
    inner,m=assemble_rings(parts["inner"])
    if outer!="rings-structural" or inner!="rings-structural":
        return "outer-"+outer if outer!="rings-structural" else "inner-"+inner,[],[]
    if {i for p in parts["outer"] for i in p}.intersection(i for p in parts["inner"] for i in p):
        return "outer-inner-shared-node",[],[]
    return "rings-structural",n,m



def assemble(parts):
    status,rings=assemble_rings(parts)
    return status,len(rings)


def relation_status(db, oid, kind):
    status,outer,inner=relation_rings(db,oid,kind)
    return status,len(outer),len(inner)


def audit(src):
    counts={"w":Counter(),"r":Counter(),"multipolygonAll":Counter()}
    rings=Counter()
    for (oid,) in src.execute("SELECT object_id FROM poi_candidate WHERE kind='w' ORDER BY object_id"):
        status,_=way_refs(src,oid)
        counts["w"][status]+=1
    for oid,kind in src.execute("SELECT r.id,r.type FROM relation r JOIN poi_candidate p ON p.kind='r' AND p.object_id=r.id ORDER BY r.id"):
        status,n,m=relation_status(src,oid,kind)
        counts["r"][status]+=1
        rings["poiOuter"]+=n
        rings["poiInner"]+=m
    for (oid,) in src.execute("SELECT id FROM relation WHERE type='multipolygon' ORDER BY id"):
        status,n,m=relation_status(src,oid,"multipolygon")
        counts["multipolygonAll"][status]+=1
        rings["allOuter"]+=n
        rings["allInner"]+=m
    return dict(statusCounts={k:dict(sorted(v.items())) for k,v in counts.items()},ringCounts=dict(rings))


def main():
    if len(sys.argv)!=3:
        raise SystemExit("usage: python3 -B poi-geometry-audit.py ABSOLUTE_STAGING_DIR NEW_ABSOLUTE_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b=map(Path,sys.argv[1:])
    if not a.is_absolute() or not b.is_absolute():
        raise ValueError("absolute paths required")
    src=a.resolve(strict=True)
    out=b.parent.resolve(strict=True)/b.name
    for x,y in [(repo,src),(repo,out),(src,out)]:
        stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("new output directory and 1 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    base=repo/"experiments/phase5-geodata"
    e=json.loads((base/"staging-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    search=json.loads((base/"node-search-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    dbpath=stage.read_regular(src,"staging.sqlite")
    report=stage.read_regular(src,"staging-report.json")
    if stage.file_hash(dbpath)!=e["sqliteSha256"] or stage.file_hash(report)!=search["stagingReportSha256"]:
        raise ValueError("fixed staging input mismatch")
    stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    for suffix in ("-wal","-shm","-journal"):
        p=Path(str(dbpath)+suffix)
        if p.exists() or p.is_symlink():
            raise ValueError("source database has sidecar")
    out.mkdir(mode=0o700)
    db=sqlite3.connect(dbpath.as_uri()+"?mode=ro",uri=True)
    try:
        db.execute("PRAGMA query_only=ON")
        result=audit(db)
    finally:
        db.close()
    for kind in ("w","r"):
        if sum(result["statusCounts"][kind].values())!=e["poiCandidateObjects"][kind]:
            raise ValueError("POI candidate count mismatch")
    expected=sum(g["relations"] for g in e["relationGroups"] if g["type"]=="multipolygon")
    if sum(result["statusCounts"]["multipolygonAll"].values())!=expected:
        raise ValueError("multipolygon count mismatch")
    if stage.file_hash(dbpath)!=e["sqliteSha256"] or stage.file_hash(report)!=search["stagingReportSha256"]:
        raise ValueError("source changed")
    result=dict(schema="phase5-geodata-poi-geometry-audit-v1",head=head,
        stagingSha256=e["sqliteSha256"],stagingReportSha256=search["stagingReportSha256"],
        sourceSha256=e["sourceSha256"],boundarySha256=e["boundarySha256"],license="ODbL-1.0",
        status="structural-diagnostics-only",missionEligible=False,**result,
        elapsedSeconds=round(time.monotonic()-start,3),
        peakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        limitations=["node-ID closure only, not coordinate validity, polygon topology or area semantics",
                     "all staged candidates, including outside boundary; overlapping categories",
                     "no nested relation expansion, blank-role inference, centroid or deduplication",
                     "no walking access, route, photo permission or mission eligibility"])
    with (out/"geometry-audit-report.json").open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
