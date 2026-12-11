"""Experimental pedestrian topology, not a navigable or permitted route graph."""
from collections import Counter
import importlib.util
import json
import math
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
TRIAL={"footway","pedestrian","path","living_street","residential","service","steps"}
FOOT_OK={"yes","designated","permissive"}
ACCESS_OK={"yes","designated","permissive"}
CONFLICT_KEYS=("barrier","ford","indoor","level","railway","construction","disused","abandoned")


def has_conditions(tags):
    return any(":conditional" in k or k in ("opening_hours","access:lanes","foot:lanes","foot:forward","foot:backward","oneway:foot","direction") for k in tags)


def way_class(tags,trial=TRIAL):
    if tags.get("highway") not in trial:
        return "highway-outside-trial"
    if tags.get("foot") not in (None,*FOOT_OK) or tags.get("access") not in (None,*ACCESS_OK):
        return "access-unknown-or-restricted"
    if has_conditions(tags) or tags.get("oneway") not in (None,"no"):
        return "direction-or-condition-unsupported"
    if (any(k in tags for k in CONFLICT_KEYS) or tags.get("layer") not in (None,"0")
        or tags.get("bridge") not in (None,"no") or tags.get("tunnel") not in (None,"no")
        or tags.get("area") not in (None,"no")):
        return "structure-or-area-unsupported"
    return "explicit-foot-trial" if tags.get("foot") in FOOT_OK else "default-foot-trial"


def node_allowed(tags):
    return (not any(k in tags for k in CONFLICT_KEYS)
        and tags.get("foot") in (None,*FOOT_OK) and tags.get("access") in (None,*ACCESS_OK)
        and not has_conditions(tags) and tags.get("layer") in (None,"0")
        and tags.get("bridge") in (None,"no") and tags.get("tunnel") in (None,"no"))


def init(db):
    db.executescript("""
    CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE way_classification(way_id INTEGER PRIMARY KEY,status TEXT NOT NULL);
    CREATE TABLE vertex(node_id INTEGER PRIMARY KEY,lon REAL NOT NULL,lat REAL NOT NULL);
    CREATE TABLE edge(way_id INTEGER NOT NULL,ordinal INTEGER NOT NULL,
        u INTEGER NOT NULL REFERENCES vertex(node_id),v INTEGER NOT NULL REFERENCES vertex(node_id),
        distance_m REAL NOT NULL CHECK(distance_m>0),mission_eligible INTEGER NOT NULL CHECK(mission_eligible=0),
        PRIMARY KEY(way_id,ordinal),FOREIGN KEY(way_id) REFERENCES way_classification(way_id));
    CREATE INDEX edge_u ON edge(u);
    CREATE INDEX edge_v ON edge(v);
    """)
    db.execute("PRAGMA foreign_keys=ON")


def node_rows(src,refs):
    ids=sorted(set(refs))
    found={}
    for i in range(0,len(ids),500):
        part=ids[i:i+500]
        for n,x,y,inside,raw in src.execute("SELECT id,lon,lat,inside_boundary,tags_json FROM node WHERE id IN ("+
                ",".join("?" for _ in part)+")",part):
            found[n]=(x,y,inside,json.loads(raw))
    return found


class Components:
    def __init__(self):
        self.parent={}
        self.size={}
    def root(self,x):
        if x not in self.parent:
            self.parent[x]=x
            self.size[x]=1
        while self.parent[x]!=x:
            self.parent[x]=self.parent[self.parent[x]]
            x=self.parent[x]
        return x
    def link(self,a,b):
        a,b=self.root(a),self.root(b)
        if a!=b:
            if self.size[a]<self.size[b]:
                a,b=b,a
            self.parent[b]=a
            self.size[a]+=self.size.pop(b)


def build(src,dst,*,classifier=way_class,components=None,node_classifier=None):
    if node_classifier is None:
        node_classifier=lambda oid,tags:node_allowed(tags)
    init(dst)
    ways=Counter()
    edges=Counter()
    components=Components() if components is None else components
    # Only shared OSM node IDs create connectivity; never intersect lines spatially.
    for oid,raw,refs_raw in src.execute("""SELECT w.id,w.tags_json,w.node_refs_json
        FROM search_tag t JOIN way w ON t.kind='w' AND t.object_id=w.id
        WHERE t.key='highway' ORDER BY w.id"""):
        status=classifier(json.loads(raw))
        ways[status]+=1
        dst.execute("INSERT INTO way_classification VALUES (?,?)",(oid,status))
        if status not in ("explicit-foot-trial","default-foot-trial"):
            continue
        refs=json.loads(refs_raw)
        if len(refs)<2 or len(refs)>100000:
            edges["way-reference-limit-or-short"]+=1
            continue
        nodes=node_rows(src,refs)
        for i,(u,v) in enumerate(zip(refs,refs[1:])):
            if u not in nodes or v not in nodes:
                edges["missing-node"]+=1
                continue
            x,y,inside,a=nodes[u]
            z,w,other,b=nodes[v]
            if not inside or not other:
                edges["boundary-endpoint-outside"]+=1
                continue
            if not node_classifier(u,a) or not node_classifier(v,b):
                edges["node-restriction-or-structure"]+=1
                continue
            dist=search.distance_m(x,y,z,w)
            if not math.isfinite(dist) or dist<=0 or u==v:
                edges["zero-or-invalid-distance"]+=1
                continue
            dst.executemany("INSERT OR IGNORE INTO vertex VALUES (?,?,?)",((u,x,y),(v,z,w)))
            dst.execute("INSERT INTO edge VALUES (?,?,?,?,?,0)",(oid,i,u,v,dist))
            components.link(u,v)
            edges["candidate-stored"]+=1
    n=dst.execute("SELECT count(*) FROM vertex").fetchone()[0]
    if n!=len(components.parent) or n!=sum(components.size.values()):
        raise ValueError("component count mismatch")
    if dst.execute("SELECT count(*) FROM edge").fetchone()[0]!=edges["candidate-stored"]:
        raise ValueError("edge count mismatch")
    return dict(wayStatusCounts=dict(ways),segmentStatusCounts=dict(edges),vertices=n,
        components=len(components.size),largestComponentVertices=max(components.size.values(),default=0),
        stagedRestrictionRelations=src.execute("SELECT count(*) FROM relation WHERE type='restriction'").fetchone()[0])


def main():
    if len(sys.argv)!=3:
        raise SystemExit("usage: python3 -B foot-topology.py ABSOLUTE_STAGING_DIR NEW_ABSOLUTE_OUTPUT_DIR")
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
    e=json.loads((base/"staging-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    se=json.loads((base/"node-search-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    dbpath=stage.read_regular(src,"staging.sqlite")
    rp=stage.read_regular(src,"staging-report.json")
    def verify():
        if stage.file_hash(dbpath)!=e["sqliteSha256"] or stage.file_hash(rp)!=se["stagingReportSha256"]:
            raise ValueError("fixed staging mismatch")
        for suffix in ("-wal","-shm","-journal"):
            p=Path(str(dbpath)+suffix)
            if p.exists() or p.is_symlink():
                raise ValueError("source has sidecar")
    verify()
    stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    out.mkdir(mode=0o700)
    output=out/"foot-topology.sqlite"
    db=sqlite3.connect(dbpath.as_uri()+"?mode=ro",uri=True)
    dst=sqlite3.connect(output)
    meta=dict(schema="phase5-geodata-foot-topology-v1",head=head,stagingSha256=e["sqliteSha256"],
        stagingReportSha256=se["stagingReportSha256"],sourceSha256=e["sourceSha256"],boundarySha256=e["boundarySha256"],
        license="ODbL-1.0",attribution="OpenStreetMap contributors; https://www.openstreetmap.org/copyright",
        status="trial-topology-only",missionEligible=False,trialHighwayValues=sorted(TRIAL))
    try:
        db.execute("PRAGMA query_only=ON")
        result=build(db,dst)
        if sum(result["wayStatusCounts"].values())!=db.execute("SELECT count(*) FROM search_tag WHERE kind='w' AND key='highway'").fetchone()[0]:
            raise ValueError("highway count mismatch")
        dst.executemany("INSERT INTO metadata VALUES (?,?)",[(k,stage.compact(v)) for k,v in meta.items()])
        dst.commit()
        if dst.execute("PRAGMA quick_check").fetchall()!=[("ok",)] or dst.execute("PRAGMA foreign_key_check").fetchall():
            raise ValueError("SQLite integrity check failed")
    finally:
        db.close()
        dst.close()
    verify()
    result={**meta,**result,"sqliteSha256":stage.file_hash(output),"sqliteBytes":output.stat().st_size,
        "elapsedSeconds":round(time.monotonic()-start,3),"peakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        "limitations":["trial highway subset and tag exclusions, not a legal pedestrian access classifier",
                     "undirected topology only; restrictions, crossings, grade separation and directional semantics not fully verified",
                     "spherical segment lengths, not travel times; no station or POI connectors",
                     "shared node identity is not proof of traversability; no routing or mission eligibility"]}
    with (out/"foot-topology-report.json").open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
