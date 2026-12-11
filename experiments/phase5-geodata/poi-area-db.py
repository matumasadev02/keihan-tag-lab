"""Build a conservative research-only polygon candidate DB from fixed staging.

Explicit tag rules are a trial subset, not an exhaustive OSM area classifier.
Coordinates are integer 1e-7 degree units; bbox lookup is not a distance query.
"""
from collections import Counter
import importlib.util
import json
from pathlib import Path
import resource
import shutil
import sqlite3
import sys
import time

spec=importlib.util.spec_from_file_location("coordinate",Path(__file__).with_name("poi-coordinate-audit.py"))
coord=importlib.util.module_from_spec(spec)
spec.loader.exec_module(coord)
stage=coord.stage
structural=coord.structural

# Deliberately small research allowlist for implicit area candidates.
AREA_TRIAL={"leisure":{"park","garden","playground"},
            "amenity":{"parking","grave_yard"},
            "tourism":{"camp_site","caravan_site","picnic_site"}}
LINE_CONFLICT=("highway","railway","waterway","barrier","route","power")


def semantic(kind,tags):
    area=tags.get("area")
    if area=="no":
        return "explicit-no"
    if area not in (None,"yes"):
        return "unsupported-area-tag"
    if any(key in tags for key in LINE_CONFLICT):
        return "mixed-linear-tags-unsupported"
    if area=="yes":
        return "explicit-yes"
    if kind=="r" and tags.get("type")=="multipolygon":
        return "multipolygon-trial"
    if any(tags.get(k) in values for k,values in AREA_TRIAL.items()):
        return "implicit-area-trial"
    return "unknown-area-semantics"


def geometry(db,kind,oid,relation_type=None):
    if kind=="w":
        status,refs=structural.way_refs(db,oid)
        if status!="closed-ring-structural":
            return "structural:"+status,None
        outer,inner=[refs],[]
    else:
        status,outer,inner=structural.relation_rings(db,oid,relation_type)
        if status!="rings-structural":
            return "structural:"+status,None
    shells=[coord.coordinates(db,p) for p in outer]
    holes=[coord.coordinates(db,p) for p in inner]
    if any(p is None for p in shells+holes):
        return "coordinate-unavailable-or-unsupported",None
    status=coord.polygon_status(shells,holes)
    if status!="simple-planar-area-candidate":
        return status,None
    polygons=[{"outer":shell,"inner":[]} for shell in shells]
    budget=coord.Budget()
    try:
        for hole in holes:
            matches=[i for i,shell in enumerate(shells) if coord.locate(hole[0],shell,budget)==1]
            if len(matches)!=1:
                raise ValueError("inconsistent hole assignment")
            polygons[matches[0]]["inner"].append(hole)
    except coord.BudgetExceeded:
        # The coordinate audit may have passed, but export remains unsupported.
        return status,None
    return status,polygons


def bounds_of(polygons):
    xs=[x for p in polygons for x,y in p["outer"]]
    ys=[y for p in polygons for x,y in p["outer"]]
    return min(xs),max(xs),min(ys),max(ys)


def init(db):
    db.executescript("""
    CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE classification(kind TEXT NOT NULL CHECK(kind IN ('w','r')),
        osm_id INTEGER NOT NULL, geometry_status TEXT NOT NULL, semantic_status TEXT NOT NULL,
        export_status TEXT NOT NULL, mission_eligible INTEGER NOT NULL CHECK(mission_eligible=0),
        PRIMARY KEY(kind,osm_id));
    CREATE TABLE area_candidate(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,osm_id INTEGER NOT NULL,
        tags_json TEXT NOT NULL,polygon_json TEXT NOT NULL,boundary_status TEXT NOT NULL,
        mission_eligible INTEGER NOT NULL CHECK(mission_eligible=0),
        UNIQUE(kind,osm_id),FOREIGN KEY(kind,osm_id) REFERENCES classification(kind,osm_id));
    CREATE VIRTUAL TABLE area_bbox USING rtree_i32(id,min_x,max_x,min_y,max_y);
    """)
    db.execute("PRAGMA foreign_keys=ON")


def lookup(db,west,east,south,north):
    if not all(type(n) is int for n in (west,east,south,north)) or west>east or south>north:
        raise ValueError("invalid integer bbox")
    return db.execute("""SELECT a.kind,a.osm_id FROM area_bbox b JOIN area_candidate a ON a.id=b.id
        WHERE b.min_x<=? AND b.max_x>=? AND b.min_y<=? AND b.max_y>=?
        ORDER BY a.kind,a.osm_id""",(east,west,north,south)).fetchall()


def build(src,dst,boundary):
    init(dst)
    geom={k:Counter() for k in ("w","r")}
    exported={k:Counter() for k in ("w","r")}
    semantics={k:Counter() for k in ("w","r")}
    area_flags=Counter()
    boundary_counts=Counter()
    west,east,south,north=boundary
    for kind,query in (("w","SELECT w.id,w.tags_json,NULL FROM way w JOIN poi_candidate p ON p.kind='w' AND p.object_id=w.id ORDER BY w.id"),
                       ("r","SELECT r.id,r.tags_json,r.type FROM relation r JOIN poi_candidate p ON p.kind='r' AND p.object_id=r.id ORDER BY r.id")):
        for oid,raw,relation_type in src.execute(query):
            tags=json.loads(raw)
            status,polygons=geometry(src,kind,oid,relation_type)
            geom[kind][status]+=1
            meaning=semantic(kind,tags)
            semantics[kind][meaning]+=1
            if kind=="w" and status=="simple-planar-area-candidate":
                flag=tags.get("area")
                area_flags["explicit-yes" if flag=="yes" else "explicit-no" if flag=="no" else "unspecified-or-other"]+=1
            export="geometry-not-supported"
            if status=="simple-planar-area-candidate":
                if meaning not in ("explicit-yes","implicit-area-trial","multipolygon-trial"):
                    export="semantics-not-supported"
                elif polygons is None:
                    export="hole-assignment-budget-exhausted"
                else:
                    export="candidate-stored"
            exported[kind][export]+=1
            dst.execute("INSERT INTO classification VALUES (?,?,?,?,?,0)",(kind,oid,status,meaning,export))
            if export!="candidate-stored":
                continue
            x0,x1,y0,y1=bounds_of(polygons)
            relation=("bbox-disjoint" if x1<west or x0>east or y1<south or y0>north
                      else "bbox-contained" if west<=x0<=x1<=east and south<=y0<=y1<=north
                      else "bbox-overlap")
            boundary_counts[relation]+=1
            cur=dst.execute("INSERT INTO area_candidate(kind,osm_id,tags_json,polygon_json,boundary_status,mission_eligible) VALUES (?,?,?,?,?,0)",
                            (kind,oid,raw,stage.compact(polygons),relation))
            dst.execute("INSERT INTO area_bbox VALUES (?,?,?,?,?)",(cur.lastrowid,x0,x1,y0,y1))
    return dict(geometryStatusCounts={k:dict(v) for k,v in geom.items()},
                semanticStatusCounts={k:dict(v) for k,v in semantics.items()},
                exportStatusCounts={k:dict(v) for k,v in exported.items()},
                simpleWayAreaFlags=dict(area_flags),bboxBoundaryCounts=dict(boundary_counts))


def main():
    if len(sys.argv)!=3:
        raise SystemExit("usage: python3 -B poi-area-db.py ABSOLUTE_STAGING_DIR NEW_ABSOLUTE_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b=map(Path,sys.argv[1:])
    if not a.is_absolute() or not b.is_absolute():
        raise ValueError("absolute paths required")
    src=a.resolve(strict=True)
    out=b.parent.resolve(strict=True)/b.name
    for x,y in [(repo,src),(repo,out),(src,out)]:
        stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<2*1024**3:
        raise ValueError("new output directory and 2 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    base=repo/"experiments/phase5-geodata"
    def evidence(name):
        return json.loads((base/name).read_text(encoding="utf-8"))
    e=evidence("coordinate-audit-evidence-2026-12-11.json")
    se=evidence("staging-evidence-2026-12-11.json")
    acq=evidence("acquisition-evidence-2026-12-11.json")
    dbpath=stage.read_regular(src,"staging.sqlite")
    report=stage.read_regular(src,"staging-report.json")
    if any(e[k]!=se[k] for k in ("sourceSha256","boundarySha256")) or e["stagingSha256"]!=se["sqliteSha256"]:
        raise ValueError("evidence mismatch")
    def verify():
        if stage.file_hash(dbpath)!=e["stagingSha256"] or stage.file_hash(report)!=e["stagingReportSha256"]:
            raise ValueError("fixed staging input mismatch")
        for suffix in ("-wal","-shm","-journal"):
            p=Path(str(dbpath)+suffix)
            if p.exists() or p.is_symlink():
                raise ValueError("source database has sidecar")
    verify()
    stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    if acq["source"]["boundarySha256"]!=e["boundarySha256"]:
        raise ValueError("boundary mismatch")
    ring=acq["boundary"]["geometry"]["coordinates"][0]
    # Round outwards, not inwards, for a conservative comparison.
    import math
    boundary=(math.floor(min(p[0] for p in ring)*10**7),math.ceil(max(p[0] for p in ring)*10**7),
              math.floor(min(p[1] for p in ring)*10**7),math.ceil(max(p[1] for p in ring)*10**7))
    out.mkdir(mode=0o700)
    output=out/"poi-area.sqlite"
    db=sqlite3.connect(dbpath.as_uri()+"?mode=ro",uri=True)
    dst=sqlite3.connect(output)
    meta=dict(schema="phase5-geodata-poi-area-v1",head=head,stagingSha256=e["stagingSha256"],
        stagingReportSha256=e["stagingReportSha256"],sourceSha256=e["sourceSha256"],boundarySha256=e["boundarySha256"],
        coordinateAuditHead=e["head"],license="ODbL-1.0",attribution="OpenStreetMap contributors; https://www.openstreetmap.org/copyright",
        coordinateUnits="1e-7 degree lon,lat",status="research-area-candidates-only",missionEligible=False,
        implicitAreaTrial={k:sorted(v) for k,v in AREA_TRIAL.items()},linearConflictKeys=list(LINE_CONFLICT))
    try:
        db.execute("PRAGMA query_only=ON")
        result=build(db,dst,boundary)
        if any(result["geometryStatusCounts"][k]!=e["statusCounts"][k] for k in ("w","r")) or result["simpleWayAreaFlags"]!=e["simpleWayAreaFlags"]:
            raise ValueError("coordinate classification differs from recorded audit")
        for k,v in se["poiCandidateObjects"].items():
            if k in ("w","r") and sum(result["geometryStatusCounts"][k].values())!=v:
                raise ValueError("candidate count mismatch")
        n=dst.execute("SELECT count(*) FROM area_candidate").fetchone()[0]
        if (n!=sum(result["bboxBoundaryCounts"].values()) or n!=dst.execute("SELECT count(*) FROM area_bbox").fetchone()[0]
            or n!=sum(v.get("candidate-stored",0) for v in result["exportStatusCounts"].values())):
            raise ValueError("area index count mismatch")
        dst.executemany("INSERT INTO metadata VALUES (?,?)",[(k,stage.compact(v)) for k,v in meta.items()])
        dst.commit()
        if dst.execute("PRAGMA quick_check").fetchall()!=[("ok",)] or dst.execute("PRAGMA foreign_key_check").fetchall():
            raise ValueError("SQLite integrity check failed")
    finally:
        db.close()
        dst.close()
    verify()
    result={**meta,**result,"storedAreas":n,"sqliteSha256":stage.file_hash(output),"sqliteBytes":output.stat().st_size,
        "elapsedSeconds":round(time.monotonic()-start,3),"peakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        "limitations":["conservative experimental tag subset, not full OSM area semantics",
                     "local planar ring validation, no independent geometry library comparison",
                     "bbox candidates only; no precise boundary clip, metric distance, access or centroid",
                     "no deduplication, walking route, real-world permission or mission eligibility"]}
    with (out/"area-report.json").open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
