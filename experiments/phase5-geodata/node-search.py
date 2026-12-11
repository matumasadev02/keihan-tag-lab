"""Research-only node spatial index and fixed-staging diagnostics."""
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import re
import resource
import shutil
import sqlite3
import sys
import time

spec = importlib.util.spec_from_file_location("stage_osm", Path(__file__).with_name("stage-osm.py"))
stage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage)
RADIUS_M = 6371008.8
QID = re.compile(r"Q[1-9][0-9]*\Z")


def init(db):
    db.executescript("""
    CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE candidate(id INTEGER PRIMARY KEY, lon REAL NOT NULL, lat REAL NOT NULL,
        tags_json TEXT NOT NULL, mission_eligible INTEGER NOT NULL CHECK(mission_eligible=0));
    CREATE VIRTUAL TABLE candidate_rtree USING rtree(id,min_lon,max_lon,min_lat,max_lat);
    CREATE TABLE qid_candidate(qid TEXT PRIMARY KEY, object_count INTEGER NOT NULL);
    """)


def distance_m(a, b, c, d):
    x, y = math.radians(b), math.radians(d)
    h = math.sin((y-x)/2)**2 + math.cos(x)*math.cos(y)*math.sin(math.radians(c-a)/2)**2
    return 2*RADIUS_M*math.asin(math.sqrt(min(1,max(0,h))))


def within(db, lon, lat, radius):
    if not (math.isfinite(lon) and math.isfinite(lat) and -180<lon<180 and -80<lat<80
            and math.isfinite(radius) and 0<radius<=5000):
        raise ValueError("unsupported local query")
    delta = math.degrees(radius/RADIUS_M)
    # Conservative longitude extent across the latitude band; exact spherical
    # distance is checked after the index lookup. No antimeridian support.
    width = delta / math.cos(math.radians(abs(lat)+delta))
    if lon-width <= -180 or lon+width >= 180:
        raise ValueError("query crosses longitude boundary")
    rows = db.execute("""
        SELECT c.id,c.lon,c.lat FROM candidate_rtree r JOIN candidate c ON r.id=c.id
        WHERE r.max_lon>=? AND r.min_lon<=? AND r.max_lat>=? AND r.min_lat<=?
        """,(lon-width,lon+width,lat-delta,lat+delta))
    return sorted((oid for oid,x,y in rows if distance_m(lon,lat,x,y)<=radius))


def build(src, db):
    init(db)
    # Only explicitly tagged node candidates inside the provisional rectangle.
    # No geometry is invented for ways or relations.
    n = 0
    for row in src.execute("""
        SELECT n.id,n.lon,n.lat,n.tags_json FROM poi_candidate p JOIN node n ON p.object_id=n.id
        WHERE p.kind='n' AND n.inside_boundary=1 ORDER BY n.id
        """):
        oid,x,y,tags = row
        db.execute("INSERT INTO candidate VALUES (?,?,?,?,0)",row)
        db.execute("INSERT INTO candidate_rtree VALUES (?,?,?,?,?)",(oid,x,x,y,y))
        n+=1
    qids = {}
    invalid = 0
    # Each source OSM object retains its own identity. This list is a request
    # candidate catalogue, not a verified entity mapping.
    for (value,) in src.execute("SELECT value FROM search_tag WHERE key='wikidata'"):
        if QID.fullmatch(value):
            qids[value] = qids.get(value,0)+1
        else:
            invalid+=1
    db.executemany("INSERT INTO qid_candidate VALUES (?,?)", sorted(qids.items()))
    return {"insideNodeCandidates":n,"uniqueQids":len(qids),"invalidQidObjects":invalid,
            "qidSourceObjects":sum(qids.values())}


def diagnostics(src):
    # Do not expose arbitrary OSM names, addresses or contributor fields.
    values = []
    for key in stage.POI_KEYS+("railway","entrance"):
        rows = src.execute("""
            SELECT value,count(*) FROM search_tag WHERE key=? GROUP BY value
            ORDER BY count(*) DESC,value LIMIT 20
            """,(key,)).fetchall()
        values.append(dict(key=key,topValues=[dict(value=v,objects=n) for v,n in rows]))
    restrictions = []
    for rid,tags_json in src.execute("""
        SELECT r.id,r.tags_json FROM relation r WHERE r.type='restriction'
        AND EXISTS(SELECT 1 FROM missing_direct_member m WHERE m.relation_id=r.id)
        ORDER BY r.id
        """):
        tags = json.loads(tags_json)
        selected = {k:v for k,v in tags.items() if k=="restriction" or k=="except" or k.startswith("restriction:")}
        missing = [dict(kind=k,id=i,role=role) for k,i,role in src.execute(
            "SELECT member_kind,member_id,role FROM missing_direct_member WHERE relation_id=? ORDER BY ordinal",(rid,))]
        restrictions.append(dict(id=rid,tags=selected,missing=missing,walkingApplicability="unverified"))
    return dict(tagValueCounts=values,incompleteRestrictions=restrictions)


def main():
    if len(sys.argv)!=3:
        raise SystemExit("usage: python3 -B node-search.py ABSOLUTE_STAGING_DIR NEW_ABSOLUTE_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b=map(Path,sys.argv[1:])
    if not a.is_absolute() or not b.is_absolute():
        raise ValueError("absolute paths required")
    source=a.resolve(strict=True)
    out=b.parent.resolve(strict=True)/b.name
    for x,y in [(repo,source),(repo,out),(source,out)]:
        stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("new output directory and at least 1 GiB required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    e=json.loads((repo/"experiments/phase5-geodata/staging-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    acq=json.loads((repo/"experiments/phase5-geodata/acquisition-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    reportpath=stage.read_regular(source,"staging-report.json")
    report_sha=stage.file_hash(reportpath)
    report=json.loads(reportpath.read_text(encoding="utf-8"))
    for key in ("head","extractionHead","sourceSha256","boundarySha256","inputSha256","sqliteSha256","sqliteBytes","counts","status","missionEligible"):
        if report[key]!=e[key]:
            raise ValueError("fixed staging evidence mismatch: "+key)
    if report["schema"]!="phase5-geodata-staging-v1" or report["missionEligible"] is not False:
        raise ValueError("expected staging-only source")
    stage.run_git(repo,"merge-base","--is-ancestor",report["head"],head)
    dbpath=stage.read_regular(source,"staging.sqlite")
    if dbpath.stat().st_size!=e["sqliteBytes"] or stage.file_hash(dbpath)!=e["sqliteSha256"]:
        raise ValueError("fixed database hash mismatch")
    for suffix in ("-wal","-shm","-journal"):
        if Path(str(dbpath)+suffix).exists():
            raise ValueError("source database has sidecar; close writers first")
    stationpath=repo/"data/keihan-3way/stations.json"
    if stage.file_hash(stationpath)!=acq["source"]["stationSha256"]:
        raise ValueError("station version mismatch")
    stations=json.loads(stationpath.read_text(encoding="utf-8"))
    if len(stations)!=59 or len({s["id"] for s in stations})!=59:
        raise ValueError("expected fixed 59 stations")
    out.mkdir(mode=0o700)
    target=out/"node-search.sqlite"
    print("[1/3] Build point-only candidate index",file=sys.stderr,flush=True)
    src=sqlite3.connect(dbpath.as_uri()+"?mode=ro",uri=True)
    db=sqlite3.connect(target)
    try:
        src.execute("PRAGMA query_only=ON")
        result=build(src,db)
        print("[2/3] Audit tags, restriction gaps and 59-station proximity",file=sys.stderr,flush=True)
        result.update(diagnostics(src))
        result["stations"]=[dict(stationId=s["id"],within500m=len(within(db,s["lng"],s["lat"],500)),
                                within1000m=len(within(db,s["lng"],s["lat"],1000)),
                                within2000m=len(within(db,s["lng"],s["lat"],2000))) for s in sorted(stations,key=lambda s:s["id"])]
        meta=dict(schema="phase5-geodata-node-search-v1",head=head,stagingHead=report["head"],
                  stagingSha256=report["sqliteSha256"],stagingReportSha256=report_sha,
                  sourceSha256=report["sourceSha256"],boundarySha256=report["boundarySha256"],
                  license="ODbL-1.0",attribution="OpenStreetMap contributors; https://www.openstreetmap.org/copyright",
                  missionEligible=False)
        db.executemany("INSERT INTO metadata VALUES (?,?)",((k,stage.compact(v)) for k,v in meta.items()))
        db.commit()
        if db.execute("PRAGMA quick_check").fetchall()!=[("ok",)]:
            raise ValueError("SQLite integrity check failed")
    finally:
        src.close()
        db.close()
    print("[3/3] Verify source identity and save report",file=sys.stderr,flush=True)
    if stage.file_hash(dbpath)!=e["sqliteSha256"] or stage.file_hash(reportpath)!=report_sha:
        raise ValueError("source changed")
    report={**meta,**result,"status":"research-only","sqliteSha256":stage.file_hash(target),
            "sqliteBytes":target.stat().st_size,"elapsedSeconds":round(time.monotonic()-start,3),
            "peakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
            "limitations":["node-only search; no deduplication or way/relation geometry",
                           "spherical distance from station representative coordinate; not walking distance or entrance matching",
                           "QIDs unverified; no network requests","restriction applicability unverified",
                           "no mission eligibility or real-world permission"]}
    with (out/"node-search-report.json").open("x",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(report,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
