"""Offline staging only. No mission eligibility, geometry assembly or live API.

Read Osmium OPL sequentially, preserve OSM IDs and object references without
contributor metadata, and audit direct relation-member availability in SQLite.
"""
import hashlib
import json
import math
import os
from pathlib import Path
import re
import resource
import shutil
import sqlite3
import subprocess
import sys
import time

POI_KEYS = ("tourism", "historic", "amenity", "leisure", "artwork_type")
SEARCH_KEYS = POI_KEYS + ("railway", "entrance", "wikidata", "highway")
ID = re.compile(r"[1-9][0-9]*\Z")
ESC = re.compile(r"%([0-9a-fA-F]{1,6})%")
SHA = re.compile(r"[a-f0-9]{64}\Z")


def positive_id(s):
    if not ID.fullmatch(s) or int(s) > 2**63-1:
        raise ValueError("invalid OSM ID")
    return int(s)


def decode(s):
    parts, pos = [], 0
    for match in ESC.finditer(s):
        before = s[pos:match.start()]
        if "%" in before:
            raise ValueError("malformed OPL escape")
        parts.extend((before, chr(int(match[1], 16))))
        pos = match.end()
    if "%" in s[pos:]:
        raise ValueError("malformed OPL escape")
    parts.append(s[pos:])
    return "".join(parts)


def parse_tags(s):
    tags = {}
    for item in s.split(",") if s else []:
        key, sep, value = item.partition("=")
        key = decode(key)
        if not sep or not key or key in tags:
            raise ValueError("invalid or duplicate OPL tag")
        tags[key] = decode(value)
    return tags


def parse_opl(line):
    fields = line.rstrip("\r\n").split(" ")
    kind, oid = fields[0][:1], positive_id(fields[0][1:])
    if kind not in ("n", "w", "r"):
        raise ValueError("unsupported OPL object")
    values = {}
    for f in fields[1:]:
        if not f or f[0] in values:
            raise ValueError("invalid OPL field")
        values[f[0]] = f[1:]
    if values.get("d", "V") != "V":
        raise ValueError("expected visible snapshot")
    tags = parse_tags(values["T"])
    if kind == "n":
        lon, lat = float(values["x"]), float(values["y"])
        if not (math.isfinite(lon) and math.isfinite(lat)
                and -180 <= lon <= 180 and -90 <= lat <= 90):
            raise ValueError("invalid coordinate")
        body = (lon, lat)
    elif kind == "w":
        body = []
        for n in values["N"].split(",") if values["N"] else []:
            if not n.startswith("n"):
                raise ValueError("invalid way reference")
            # PBF input is not the optional locations-on-ways format.
            body.append(positive_id(n[1:]))
    else:
        body = []
        for m in values["M"].split(",") if values["M"] else []:
            member, sep, role = m.partition("@")
            if not sep or member[:1] not in ("n", "w", "r"):
                raise ValueError("invalid relation member")
            body.append((member[0], positive_id(member[1:]), decode(role)))
    return kind, oid, tags, body


def compact(v):
    return json.dumps(v, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def init_db(db):
    db.executescript("""
    CREATE TABLE metadata(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE node(id INTEGER PRIMARY KEY, lon REAL NOT NULL, lat REAL NOT NULL,
                      inside_boundary INTEGER NOT NULL CHECK(inside_boundary IN (0,1)), tags_json TEXT NOT NULL);
    CREATE TABLE way(id INTEGER PRIMARY KEY, node_refs_json TEXT NOT NULL, tags_json TEXT NOT NULL);
    CREATE TABLE relation(id INTEGER PRIMARY KEY, type TEXT, route TEXT, tags_json TEXT NOT NULL);
    CREATE TABLE relation_member(relation_id INTEGER NOT NULL, ordinal INTEGER NOT NULL,
        member_kind TEXT NOT NULL CHECK(member_kind IN ('n','w','r')), member_id INTEGER NOT NULL,
        role TEXT NOT NULL, PRIMARY KEY(relation_id,ordinal)) WITHOUT ROWID;
    CREATE TABLE search_tag(kind TEXT NOT NULL, object_id INTEGER NOT NULL, key TEXT NOT NULL,
        value TEXT NOT NULL, PRIMARY KEY(kind,object_id,key)) WITHOUT ROWID;
    CREATE VIEW poi_candidate AS
      SELECT DISTINCT kind,object_id,0 AS mission_eligible FROM search_tag
      WHERE key IN ('tourism','historic','amenity','leisure','artwork_type');
    CREATE VIEW missing_direct_member AS
      SELECT m.* FROM relation_member m
      LEFT JOIN node n ON m.member_kind='n' AND m.member_id=n.id
      LEFT JOIN way w ON m.member_kind='w' AND m.member_id=w.id
      LEFT JOIN relation r ON m.member_kind='r' AND m.member_id=r.id
      WHERE n.id IS NULL AND w.id IS NULL AND r.id IS NULL;
    """)


def ingest(db, lines, bounds):
    west, south, east, north = bounds
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
        raise ValueError("invalid extraction bounds")
    counts = dict(nodes=0, ways=0, relations=0)
    for line in lines:
        kind, oid, tags, body = parse_opl(line)
        encoded = compact(tags)
        if kind == "n":
            lon, lat = body
            db.execute("INSERT INTO node VALUES (?,?,?,?,?)",
                       (oid, lon, lat, int(west <= lon <= east and south <= lat <= north), encoded))
            counts["nodes"] += 1
        elif kind == "w":
            db.execute("INSERT INTO way VALUES (?,?,?)", (oid, compact(body), encoded))
            counts["ways"] += 1
        else:
            db.execute("INSERT INTO relation VALUES (?,?,?,?)",
                       (oid, tags.get("type"), tags.get("route"), encoded))
            db.executemany("INSERT INTO relation_member VALUES (?,?,?,?,?)",
                           ((oid, i, k, ref, role) for i, (k, ref, role) in enumerate(body)))
            counts["relations"] += 1
        db.executemany("INSERT INTO search_tag VALUES (?,?,?,?)",
                       ((kind, oid, key, tags[key]) for key in SEARCH_KEYS if key in tags))
    db.execute("CREATE INDEX search_tag_lookup ON search_tag(key,value,kind,object_id)")
    return counts


def summarize(db):
    missing = {"n": 0, "w": 0, "r": 0}
    missing.update(dict(db.execute(
        "SELECT member_kind,count(*) FROM missing_direct_member GROUP BY member_kind")))
    groups = []
    for kind, route, total, incomplete, n, w, r in db.execute("""
      WITH per_relation AS (
        SELECT relation_id,
               sum(member_kind='n') AS n,sum(member_kind='w') AS w,sum(member_kind='r') AS r
        FROM missing_direct_member GROUP BY relation_id
      )
      SELECT t.type,t.route,count(*),count(p.relation_id),
             coalesce(sum(p.n),0),coalesce(sum(p.w),0),coalesce(sum(p.r),0)
      FROM relation t LEFT JOIN per_relation p ON t.id=p.relation_id
      GROUP BY t.type,t.route ORDER BY t.type,t.route
      """):
        groups.append(dict(type=kind, route=route, relations=total, incomplete=incomplete,
                           missing=dict(n=n,w=w,r=r)))
    poi = {"n":0,"w":0,"r":0}
    poi.update(dict(db.execute("SELECT kind,count(*) FROM poi_candidate GROUP BY kind")))
    by_tag = [dict(kind=k,key=key,objects=count) for k,key,count in db.execute(
        "SELECT kind,key,count(*) FROM search_tag GROUP BY kind,key ORDER BY kind,key")]
    return dict(directMissing=missing, relationGroups=groups, poiCandidateObjects=poi,
                searchTagCounts=by_tag,
                nodesOutsideBoundary=db.execute("SELECT count(*) FROM node WHERE inside_boundary=0").fetchone()[0])


def file_hash(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024*1024), b""):
            h.update(chunk)
    return h.hexdigest()


def run_git(repo, *args):
    return subprocess.check_output(["git", *args], cwd=repo, text=True).strip()


def separate(a, b):
    if a == b or a in b.parents or b in a.parents:
        raise ValueError("source, output and checkout must be disjoint")


def read_regular(directory, name):
    path = directory / name
    if path.resolve(strict=True) != path or not path.is_file():
        raise ValueError("expected regular input file")
    return path


def main():
    if len(sys.argv) != 3:
        raise SystemExit("usage: python3 -B stage-osm.py ABSOLUTE_EXTRACTION_DIR NEW_ABSOLUTE_OUTPUT_DIR")
    start = time.monotonic()
    repo = Path(__file__).resolve().parents[2]
    source_arg, out_arg = map(Path, sys.argv[1:])
    if not source_arg.is_absolute() or not out_arg.is_absolute():
        raise ValueError("absolute paths required")
    source = source_arg.resolve(strict=True)
    out = out_arg.parent.resolve(strict=True) / out_arg.name
    if out.exists() or out.is_symlink():
        raise ValueError("output already exists")
    separate(repo,source)
    separate(repo,out)
    separate(source,out)
    if shutil.disk_usage(out.parent).free < 4*1024**3:
        raise ValueError("less than 4 GiB free; increase storage before staging")
    if run_git(repo,"status","--porcelain"):
        raise ValueError("clean committed checkout required")
    head = run_git(repo,"rev-parse","HEAD")
    evidence = json.loads((repo/"experiments/phase5-geodata/acquisition-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    expected = evidence["source"]
    report_path = read_regular(source,"report.json")
    report_sha = file_hash(report_path)
    report = json.loads(report_path.read_text(encoding="utf-8"))
    if (report["schema"] != "phase5-geodata-extraction-v1" or report["status"] != "diagnostics-only"
        or report["sourceSha256"] != expected["sha256"] or report["boundarySha256"] != expected["boundarySha256"]
        or report["stationSha256"] != expected["stationSha256"] or report["acquisitionHead"] != expected["head"]
        or report["boundaryStatus"] != "provisional-extraction-only"
        or file_hash(repo/"data/keihan-3way/stations.json") != expected["stationSha256"]
        or report["matchingPreserved"]["narrow"] is not True
        or report["results"]["regional"]["matching"] != report["results"]["narrow"]["matching"]
        or not re.fullmatch(r"[a-f0-9]{40}",report["head"])):
        raise ValueError("unexpected fixed extraction report")
    run_git(repo,"merge-base","--is-ancestor",report["head"],head)
    info = report["results"]["narrow"]
    if info["file"] != "tag-only.osm.pbf" or not SHA.fullmatch(info["sha256"]):
        raise ValueError("invalid narrow input identity")
    pbf = read_regular(source,"tag-only.osm.pbf")
    if pbf.stat().st_size != info["bytes"] or file_hash(pbf) != info["sha256"]:
        raise ValueError("PBF differs from report")
    ring = evidence["boundary"]["geometry"]["coordinates"][0]
    bounds = (min(p[0] for p in ring), min(p[1] for p in ring),
              max(p[0] for p in ring), max(p[1] for p in ring))
    env = {**os.environ,"LC_ALL":"C"}
    osmium_version = subprocess.check_output(["osmium","--version"],text=True,env=env).splitlines()[0]
    out.mkdir(mode=0o700)
    dbpath = out/"staging.sqlite"
    print("[1/3] Stream fixed narrow PBF into SQLite",file=sys.stderr,flush=True)
    db = sqlite3.connect(dbpath)
    try:
        init_db(db)
        with subprocess.Popen(["osmium","cat","--output-format=opl","--no-progress",str(pbf)],
                              stdout=subprocess.PIPE,text=True,encoding="utf-8",env=env) as child:
            try:
                counts = ingest(db,child.stdout,bounds)
            except BaseException:
                child.terminate()
                raise
            if child.wait() != 0:
                raise RuntimeError("osmium cat failed")
        if counts != info["counts"]:
            raise ValueError("staged object counts differ from extraction report")
        print("[2/3] Audit direct relation members and candidate tags",file=sys.stderr,flush=True)
        summary = summarize(db)
        metadata = dict(schema="phase5-geodata-staging-v1",head=head,extractionHead=report["head"],
                        inputSha256=info["sha256"],sourceSha256=report["sourceSha256"],
                        boundarySha256=report["boundarySha256"],license="ODbL-1.0",
                        attribution="OpenStreetMap contributors; https://www.openstreetmap.org/copyright",
                        missionEligible=False)
        db.executemany("INSERT INTO metadata VALUES (?,?)",((k,compact(v)) for k,v in metadata.items()))
        db.commit()
        if db.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
            raise ValueError("SQLite quick_check failed")
    finally:
        db.close()
    print("[3/3] Verify fixed inputs and write report",file=sys.stderr,flush=True)
    if file_hash(pbf) != info["sha256"] or file_hash(report_path) != report_sha:
        raise ValueError("input changed during staging")
    result = {**metadata,"status":"staging-only","counts":counts,**summary,
              "extractionReportSha256":report_sha,"sqliteSha256":file_hash(dbpath),
              "sqliteBytes":dbpath.stat().st_size,"sqliteVersion":sqlite3.sqlite_version,
              "pythonVersion":sys.version.split()[0],"osmiumVersion":osmium_version,
              "elapsedSeconds":round(time.monotonic()-start,3),
              "pythonPeakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
              "childPeakRssKiB":resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss,
              "limitations":["direct member audit only; no recursive completeness, cycles or assembled geometry",
                             "candidate objects are not unique physical POIs; no access or photography approval",
                             "input tag coverage is limited; no pedestrian routing or station linkage yet",
                             "peak RSS values are separate processes, not aggregate",
                             "byte-level SQLite reproducibility not asserted across versions"]}
    with (out/"staging-report.json").open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__ == "__main__":
    main()
