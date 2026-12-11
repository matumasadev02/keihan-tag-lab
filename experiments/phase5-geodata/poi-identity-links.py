"""Typed OSM identity links, not automatic physical POI deduplication."""
from collections import Counter, defaultdict
import importlib.util
import json
from pathlib import Path
import resource
import shutil
import sqlite3
import sys
import time

spec=importlib.util.spec_from_file_location("search",Path(__file__).with_name("node-search.py"))
search=importlib.util.module_from_spec(spec)
spec.loader.exec_module(search)
stage=search.stage


def attr_states(rows):
    states={}
    for row in rows:
        qid=row["qid"]
        if not search.QID.fullmatch(qid) or qid in states or row["missionEligible"] is not False:
            raise ValueError("invalid or duplicate attribute identity")
        if row["status"] not in ("response-present-unverified","identity-mismatch","missing","unresolved"):
            raise ValueError("unknown attribute status")
        states[qid]=row["status"]
    return states


def init(db):
    db.executescript("""
    CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE osm_qid_link(kind TEXT NOT NULL CHECK(kind IN ('n','w','r')),
        osm_id INTEGER NOT NULL,qid TEXT NOT NULL,poi_candidate INTEGER NOT NULL CHECK(poi_candidate IN (0,1)),
        inside_node INTEGER CHECK(inside_node IN (0,1)),response_status TEXT NOT NULL,
        mission_eligible INTEGER NOT NULL CHECK(mission_eligible=0),PRIMARY KEY(kind,osm_id));
    CREATE INDEX link_qid ON osm_qid_link(qid);
    CREATE TABLE qid_group(qid TEXT PRIMARY KEY,source_count INTEGER NOT NULL,
        poi_count INTEGER NOT NULL,kind_count INTEGER NOT NULL,response_status TEXT NOT NULL,
        mission_eligible INTEGER NOT NULL CHECK(mission_eligible=0));
    CREATE TABLE poi_member_link(relation_id INTEGER NOT NULL,ordinal INTEGER NOT NULL,
        member_kind TEXT NOT NULL,member_id INTEGER NOT NULL,role TEXT NOT NULL,
        identity_hint TEXT NOT NULL,mission_eligible INTEGER NOT NULL CHECK(mission_eligible=0),
        PRIMARY KEY(relation_id,ordinal));
    """)


LEGACY_QID_SQL = """
        SELECT t.kind,t.object_id,t.value,CASE WHEN p.object_id IS NULL THEN 0 ELSE 1 END,
               CASE WHEN t.kind='n' THEN n.inside_boundary ELSE NULL END
        FROM search_tag t LEFT JOIN poi_candidate p ON p.kind=t.kind AND p.object_id=t.object_id
        LEFT JOIN node n ON t.kind='n' AND n.id=t.object_id
        WHERE t.key='wikidata' ORDER BY t.kind,t.object_id
        """
LEGACY_MEMBER_SQL = """
        SELECT m.relation_id,m.ordinal,m.member_kind,m.member_id,m.role,rq.value,mq.value
        FROM relation_member m
        JOIN poi_candidate rp ON rp.kind='r' AND rp.object_id=m.relation_id
        JOIN poi_candidate mp ON mp.kind=m.member_kind AND mp.object_id=m.member_id
        LEFT JOIN search_tag rq ON rq.kind='r' AND rq.object_id=m.relation_id AND rq.key='wikidata'
        LEFT JOIN search_tag mq ON mq.kind=m.member_kind AND mq.object_id=m.member_id AND mq.key='wikidata'
        ORDER BY m.relation_id,m.ordinal
        """
INDEXED_QID_SQL = """
        SELECT t.kind,t.object_id,t.value,EXISTS (SELECT 1 FROM search_tag x WHERE x.kind=t.kind AND x.object_id=t.object_id AND x.key IN ('tourism','historic','amenity','leisure','artwork_type')),
               CASE WHEN t.kind='n' THEN n.inside_boundary ELSE NULL END
        FROM search_tag t
        LEFT JOIN node n ON t.kind='n' AND n.id=t.object_id
        WHERE t.key='wikidata' ORDER BY t.kind,t.object_id
        """
INDEXED_MEMBER_SQL = """
        SELECT m.relation_id,m.ordinal,m.member_kind,m.member_id,m.role,rq.value,mq.value
        FROM relation_member m
        LEFT JOIN search_tag rq ON rq.kind='r' AND rq.object_id=m.relation_id AND rq.key='wikidata'
        LEFT JOIN search_tag mq ON mq.kind=m.member_kind AND mq.object_id=m.member_id AND mq.key='wikidata'
        WHERE EXISTS (SELECT 1 FROM search_tag x WHERE x.kind='r' AND x.object_id=m.relation_id AND x.key IN ('tourism','historic','amenity','leisure','artwork_type'))
          AND EXISTS (SELECT 1 FROM search_tag x WHERE x.kind=m.member_kind AND x.object_id=m.member_id AND x.key IN ('tourism','historic','amenity','leisure','artwork_type'))
        ORDER BY m.relation_id,m.ordinal
        """


def build(src,dst,states,*,legacy=False,profile=None):
    qid_sql,member_sql=(LEGACY_QID_SQL,LEGACY_MEMBER_SQL) if legacy else (INDEXED_QID_SQL,INDEXED_MEMBER_SQL)
    if profile is not None:
        profile["queryVariant"]="legacy-view-join" if legacy else "indexed-exists"
        profile["queryPlans"]={name:[row[3] for row in src.execute("EXPLAIN QUERY PLAN "+sql)]
                               for name,sql in (("qid",qid_sql),("member",member_sql))}
    t0=time.monotonic()
    init(dst)
    groups=defaultdict(list)
    source_counts=Counter()
    poi_counts=Counter()
    invalid=0
    # All staged wikidata tags, with typed IDs and candidate membership.
    for k,oid,qid,poi,inside in src.execute(qid_sql):
        if not search.QID.fullmatch(qid):
            invalid+=1
            continue
        if qid not in states or (k=="n" and inside is None):
            raise ValueError("source identity not covered")
        status=states[qid]
        source_counts[status]+=1
        if poi:
            poi_counts[status]+=1
        groups[qid].append((k,oid,poi))
        dst.execute("INSERT INTO osm_qid_link VALUES (?,?,?,?,?,?,0)",(k,oid,qid,poi,inside,status))
    if profile is not None:
        profile['qidRowsAndInsertSeconds']=round(time.monotonic()-t0,6)
    t0=time.monotonic()
    if set(groups)!=set(states):
        raise ValueError("QID catalogue coverage mismatch")
    group_counts=Counter()
    for qid,refs in sorted(groups.items()):
        n=len(refs)
        p=sum(x[2] for x in refs)
        kinds=len({x[0] for x in refs})
        group_counts["multiple-source-objects" if n>1 else "single-source-object"]+=1
        if p>1:
            group_counts["multiple-poi-candidates"]+=1
        if kinds>1:
            group_counts["multiple-osm-kinds"]+=1
        dst.execute("INSERT INTO qid_group VALUES (?,?,?,?,?,0)",(qid,n,p,kinds,states[qid]))
    if profile is not None:
        profile['groupSeconds']=round(time.monotonic()-t0,6)
    t0=time.monotonic()
    # Direct candidate relation/member overlap is another hint, not equivalence.
    overlaps=Counter()
    for rid,ordinal,k,oid,role,rq,mq in src.execute(member_sql):
        if not (rq and mq and search.QID.fullmatch(rq) and search.QID.fullmatch(mq)):
            hint="qid-evidence-incomplete"
        elif rq==mq:
            hint="same-tagged-qid"
        else:
            hint="different-tagged-qids"
        overlaps[hint]+=1
        dst.execute("INSERT INTO poi_member_link VALUES (?,?,?,?,?,?,0)",(rid,ordinal,k,oid,role,hint))
    if profile is not None:
        profile['memberRowsAndInsertSeconds']=round(time.monotonic()-t0,6)
    return dict(uniqueQids=len(groups),validQidObjects=sum(source_counts.values()),invalidQidObjects=invalid,
        sourceObjectStatusCounts=dict(source_counts),poiObjectStatusCounts=dict(poi_counts),
        groupCounts=dict(group_counts),directPoiMemberOverlapCounts=dict(overlaps))


def main():
    if len(sys.argv)!=4:
        raise SystemExit("usage: python3 -B poi-identity-links.py ABSOLUTE_STAGING_DIR ABSOLUTE_ATTR_DIR NEW_ABSOLUTE_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b,c=map(Path,sys.argv[1:])
    if not all(p.is_absolute() for p in (a,b,c)):
        raise ValueError("absolute paths required")
    src=a.resolve(strict=True)
    attr=b.resolve(strict=True)
    out=c.parent.resolve(strict=True)/c.name
    paths=(repo,src,attr,out)
    for i,x in enumerate(paths):
        for y in paths[i+1:]:
            stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("new output directory and 1 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    base=repo/"experiments/phase5-geodata"
    def evidence(name):
        return json.loads((base/name).read_text(encoding="utf-8"))
    e=evidence("staging-evidence-2026-12-11.json")
    se=evidence("node-search-evidence-2026-12-11.json")
    ae=evidence("attribute-evidence-2026-12-11.json")
    if se["stagingSha256"]!=e["sqliteSha256"] or ae["searchSha256"]!=se["sqliteSha256"]:
        raise ValueError("evidence chain mismatch")
    dbpath=stage.read_regular(src,"staging.sqlite")
    rp=stage.read_regular(src,"staging-report.json")
    jp=stage.read_regular(attr,"attribute-candidates.jsonl")
    ap=stage.read_regular(attr,"attribute-report.json")
    def verify():
        if stage.file_hash(dbpath)!=e["sqliteSha256"] or stage.file_hash(rp)!=se["stagingReportSha256"]:
            raise ValueError("fixed staging mismatch")
        if jp.stat().st_size!=ae["outputBytes"] or stage.file_hash(jp)!=ae["outputSha256"]:
            raise ValueError("fixed attribute mismatch")
        report=json.loads(ap.read_text(encoding="utf-8"))
        if any(report.get(k)!=v for k,v in ae.items() if k!="evidenceBasis"):
            raise ValueError("attribute report mismatch")
        for suffix in ("-wal","-shm","-journal"):
            p=Path(str(dbpath)+suffix)
            if p.exists() or p.is_symlink():
                raise ValueError("source has sidecar")
        return stage.file_hash(ap)
    report_sha=verify()
    stage.run_git(repo,"merge-base","--is-ancestor",ae["head"],head)
    with jp.open(encoding="utf-8") as f:
        states=attr_states(json.loads(line) for line in f)
    if dict(Counter(states.values()))!=ae["entityStatusCounts"]:
        raise ValueError("attribute status mismatch")
    out.mkdir(mode=0o700)
    output=out/"poi-identity-links.sqlite"
    db=sqlite3.connect(dbpath.as_uri()+"?mode=ro",uri=True)
    dst=sqlite3.connect(output)
    meta=dict(schema="phase5-geodata-poi-identity-links-v1",head=head,stagingSha256=e["sqliteSha256"],
        stagingReportSha256=se["stagingReportSha256"],sourceSha256=e["sourceSha256"],boundarySha256=e["boundarySha256"],
        attributeSha256=ae["outputSha256"],attributeReportSha256=report_sha,
        license="ODbL-1.0",attributeSourceLicense="CC0-1.0",
        attribution="OpenStreetMap contributors; https://www.openstreetmap.org/copyright",
        status="identity-hints-only",missionEligible=False)
    try:
        db.execute("PRAGMA query_only=ON")
        profile={}
        result=build(db,dst,states,profile=profile)
        if result["uniqueQids"]!=se["uniqueQids"] or result["validQidObjects"]!=se["qidSourceObjects"] or result["invalidQidObjects"]!=se["invalidQidObjects"]:
            raise ValueError("fixed QID counts mismatch")
        dst.executemany("INSERT INTO metadata VALUES (?,?)",[(k,stage.compact(v)) for k,v in meta.items()])
        dst.commit()
        if dst.execute("PRAGMA quick_check").fetchall()!=[("ok",)]:
            raise ValueError("SQLite integrity check failed")
    finally:
        db.close()
        dst.close()
    if verify()!=report_sha:
        raise ValueError("input changed")
    result={**meta,**result,"queryProfile":profile,"sqliteSha256":stage.file_hash(output),"sqliteBytes":output.stat().st_size,
        "elapsedSeconds":round(time.monotonic()-start,3),"peakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        "limitations":["same tagged QID or relation membership is not proof of identical physical entities",
                     "all staged candidates including outside boundary; no area DB join or proximity matching",
                     "no names or claims copied from CC0 attribute file, only response status",
                     "no automatic merge, redirect, access, walking or mission eligibility"]}
    with (out/"identity-link-report.json").open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
