"""Research observation vertices; no POI connector or visibility/access proof."""
import argparse
from collections import Counter
from contextlib import ExitStack
import importlib.util
import json
import math
from pathlib import Path
import time

def load(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+".py"))
    m=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m
probe=load("b3e-station-poi-probes")
contact=load("poi-contact-evidence")
geo=probe.geo
routing=probe.routing
HEAD="2ff9fc7702fb1b02dcf1533ff87c5375061c2e8c"
CONTACT_SHA="4d575d85313411e7a6bd73649b79ec9876f94c0873acfb3a2fede6eea6de682b"
GAP=20
TOP=3
FOOT={"footway","pedestrian","path"}
OK={None,"yes","designated","permissive"}
HISTORIC={"memorial","monument","wayside_shrine"}
EXCLUDED={"parking","parking_entrance","bicycle_parking","school","university","kindergarten","hospital","clinic","social_facility","prison","police","place_of_worship"}

def access_hint(t):
    return (t.get("access") in OK and t.get("foot") in OK and
            not any("conditional" in k or k in ("opening_hours","indoor","level","barrier","railway") for k in t)
            and t.get("layer") in (None,"0") and t.get("fee") in (None,"no")
            and t.get("bridge") in (None,"no") and t.get("tunnel") in (None,"no"))

def landmark(t):
    return (bool(t.get("name:ja") or t.get("name")) and access_hint(t)
            and t.get("amenity") not in EXCLUDED and "parking" not in t and "entrance" not in t
            and (t.get("tourism")=="artwork" or t.get("historic") in HISTORIC))

def obstacle(t):
    return (any(k in t for k in ("barrier","building","railway","waterway","boundary","military"))
            or t.get("natural") in {"water","wetland","cliff"}
            or t.get("landuse") in {"railway","military","industrial","construction","reservoir","cemetery"}
            or t.get("highway") in {"motorway","trunk","primary","secondary","tertiary","construction"}
            or t.get("access") not in OK or t.get("foot") not in OK
            or t.get("amenity") in EXCLUDED)

def orient(a,b,c):
    return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])

def bbox(p):
    return min(x for x,y in p),min(y for x,y in p),max(x for x,y in p),max(y for x,y in p)

def overlaps(a,b):
    return a[0]<=b[2] and b[0]<=a[2] and a[1]<=b[3] and b[1]<=a[3]

def intersects(a,b,c,d):
    if not overlaps(bbox([a,b]),bbox([c,d])):
        return False
    def sign(v):
        return 0 if abs(v)<=1e-14 else 1 if v>0 else -1
    return sign(orient(a,b,c))*sign(orient(a,b,d))<=0 and sign(orient(c,d,a))*sign(orient(c,d,b))<=0

def inside(p,ring):
    hit=False
    for a,b in zip(ring,ring[1:]):
        if intersects(p,p,a,b):
            return True
        if (a[1]>p[1])!=(b[1]>p[1]) and p[0] < a[0]+(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1]):
            hit=not hit
    return hit

def conflict(a,b,coords,closed):
    if not overlaps(bbox([a,b]),bbox(coords)):
        return False
    return any(intersects(a,b,c,d) for c,d in zip(coords,coords[1:])) or (
        closed and (inside(a,coords) or inside(b,coords)))

def vertex_options(graph,x,y):
    d=math.degrees(GAP/6371008.8)
    w=d/math.cos(math.radians(abs(y)+d))
    rows=[]
    for n,u,v in graph.execute("SELECT node_id,lon,lat FROM vertex WHERE lon BETWEEN ? AND ? AND lat BETWEEN ? AND ?",(x-w,x+w,y-d,y+d)):
        dist=geo.distance(x,y,u,v)
        if dist<=GAP:
            rows.append((dist,n))
    return sorted(rows)[:TOP]

def observation(src,graph,n,vertex,dist,blocked_ways,blocked_nodes):
    def node(i):
        row=src.execute("SELECT lon,lat,inside_boundary,tags_json FROM node WHERE id=?",(i,)).fetchone()
        if row is None or row[2]!=1:
            raise ValueError("fixed node missing")
        return (row[0],row[1]),json.loads(row[3])
    a,t=node(n)
    b,v=node(vertex)
    g=graph.execute("SELECT lon,lat FROM vertex WHERE node_id=?",(vertex,)).fetchone()
    if g!=b or abs(geo.distance(*a,*b)-dist)>.00051:
        raise ValueError("vertex or distance mismatch")
    supported=set()
    for col in ("u","v"):
        for (wid,) in graph.execute(f"SELECT DISTINCT way_id FROM edge WHERE {col}=?",(vertex,)):
            raw=src.execute("SELECT tags_json FROM way WHERE id=?",(wid,)).fetchone()
            if raw is None:
                raise ValueError("missing graph way")
            tags=json.loads(raw[0])
            if wid not in blocked_ways and tags.get("highway") in FOOT and access_hint(tags):
                supported.add(wid)
    status="candidate-pending-obstacle-screen" if access_hint(t) and access_hint(v) and supported and vertex not in blocked_nodes else "access-or-footway-hint-insufficient"
    return dict(poiNodeId=n,observationNodeId=vertex,poiCoordinate=list(a),observationCoordinate=list(b),
                straightLineGapM=dist,incidentFootwayIds=sorted(supported),status=status,
                obstacleWayCount=0,obstacleWayExamples=[],visibilityStatus="unknown",permissionStatus="unknown",
                poiConnectionStatus="unknown",missionEligible=False)

def screen(src,rows):
    active=[r for r in rows if r["status"]=="candidate-pending-obstacle-screen"]
    segments=[(r,tuple(r["poiCoordinate"]),tuple(r["observationCoordinate"]),bbox([r["poiCoordinate"],r["observationCoordinate"]])) for r in active]
    missing=0
    tested=0
    # Batch node lookups; scan staged ways without an invented connector.
    batch=[]
    def flush():
        nonlocal missing,tested
        if not batch:
            return
        ids=sorted({n for _,refs in batch for n in refs})
        found={}
        for i in range(0,len(ids),500):
            part=ids[i:i+500]
            for n,x,y in src.execute("SELECT id,lon,lat FROM node WHERE id IN ("+",".join("?" for _ in part)+")",part):
                found[n]=(x,y)
        for wid,refs in batch:
            if len(refs)<2 or any(n not in found for n in refs):
                missing+=1
                continue
            coords=[found[n] for n in refs]
            tested+=1
            bounds=bbox(coords)
            for r,a,b,seg in segments:
                if overlaps(bounds,seg) and conflict(a,b,coords,len(refs)>=4 and refs[0]==refs[-1]):
                    r["obstacleWayCount"]+=1
                    if len(r["obstacleWayExamples"])<10:
                        r["obstacleWayExamples"].append(wid)
        batch.clear()
    if active:
        for wid,raw,refs in src.execute("SELECT id,tags_json,node_refs_json FROM way ORDER BY id"):
            if obstacle(json.loads(raw)):
                batch.append((wid,json.loads(refs)))
                if len(batch)>=500:
                    flush()
        flush()
    for r in active:
        r["status"]="mapped-conflict-hint" if r["obstacleWayCount"] else "no-mapped-way-conflict-found"
    return dict(screenedWays=tested,incompleteWayGeometry=missing,scope="staged selected tagged ways only; relation areas, obstacle nodes, levels, sightline and unmapped obstacles not resolved")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("contact_report",type=Path)
    p.add_argument("operator_report",type=Path)
    p.add_argument("entrance_graph",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    a=p.parse_args()
    inputs=(a.contact_report,a.operator_report,a.entrance_graph)
    if not all(x.is_absolute() for x in (*inputs,a.output,a.root)) or any(x.resolve(strict=True)!=x for x in inputs):
        raise ValueError("absolute nonsymlink inputs required")
    root=a.root.resolve(strict=True)
    out=a.output.parent.resolve(strict=True)/a.output.name
    for x in (root,geo.REPO,*inputs):
        geo.stage.separate(x,out)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    geo.stage.run_git(geo.REPO,"merge-base","--is-ancestor",HEAD,head)
    def verify():
        for path,digest in zip(inputs,(CONTACT_SHA,probe.REPORT_SHA,probe.E_SHA)):
            if geo.stage.file_hash(path)!=digest:
                raise ValueError("fixed input hash mismatch")
    verify()
    c=json.loads(a.contact_report.read_text(encoding="utf-8"))
    op=json.loads(a.operator_report.read_text(encoding="utf-8"))
    fixed=contact.rq.snapshot()
    if c["head"]!=HEAD or c["inputSha256"]!=fixed or c["targetCount"]!=45 or c["untestedMatches"]!=44 or c["missionEligible"] is not False:
        raise ValueError("fixed contact mismatch")
    starts=probe.select_starts(op)
    sp=geo.REPO/"data/keihan-3way/stations.json"
    if geo.stage.file_hash(sp)!=fixed["stations"]:
        raise ValueError("station hash mismatch")
    stations={s["id"]:s for s in json.loads(sp.read_text(encoding="utf-8"))}
    if len(stations)!=59:
        raise ValueError("fixed board mismatch")
    start_ids={h["entranceNodeId"] for hs in starts.values() for h in hs}
    rows=[]
    cases=[]
    t=time.perf_counter()
    with ExitStack() as stack:
        def db(name,key):
            return stack.enter_context(geo.read_db(geo.locate(root,name,fixed[key]),fixed[key]))
        src=db("staging.sqlite","staging")
        points=db("node-search.sqlite","points")
        b3=db("B3.sqlite","B3")
        e=stack.enter_context(geo.read_db(a.entrance_graph,probe.E_SHA))
        bw,bn,nested=routing.restriction_members(src)
        for row in c["rows"]:
            options=[]
            for v in row["proximity"]["nearest"]:
                if v["straightLineDistanceM"]<=GAP:
                    options.append(observation(src,b3,row["osmId"],v["nodeId"],v["straightLineDistanceM"],bw,bn))
            rows.append(dict(stationId=row["stationId"],poiNodeId=row["osmId"],name=row["name"],variant="B3",options=options,missionEligible=False))
        for sid,hs in sorted(starts.items()):
            st=stations[sid]
            selected=[]
            for k,n,tags,geom in geo.near_points(points,st["lng"],st["lat"],1000):
                if k!="n" or n in start_ids or not landmark(tags):
                    continue
                options=[observation(src,e,n,v,dist,bw,bn) for dist,v in vertex_options(e,geom["lon"],geom["lat"]) if v not in start_ids]
                selected.append(dict(stationId=sid,poiNodeId=n,name=tags.get("name:ja") or tags.get("name"),variant="B3E",options=options,missionEligible=False))
                if len(selected)==3:
                    break
            cases.append(dict(stationId=sid,selected=selected,pairs=[],missionEligible=False))
        all_options=[o for row in rows+[r for c in cases for r in c["selected"]] for o in row["options"]]
        screening=screen(src,all_options)
        for case in cases:
            for row in case["selected"]:
                # Choose first surviving observation vertex before any route evaluation.
                choice=next((o for o in row["options"] if o["status"]=="no-mapped-way-conflict-found"),None)
                if choice is None:
                    continue
                v=choice["observationNodeId"]
                for h in starts[case["stationId"]]:
                    n=h["entranceNodeId"]
                    member=src.execute("SELECT member_kind,member_id,role FROM relation_member WHERE relation_id=? AND ordinal=?",(h["relationOsmId"],h["memberOrdinal"])).fetchone()
                    if member!=("n",n,"") or not probe.present(e,n) or probe.present(b3,n):
                        raise ValueError("fixed start mismatch")
                    case["pairs"].append(dict(startNodeId=n,poiNodeId=row["poiNodeId"],observationNodeId=v,
                        stationOwnership="unknown",visibilityStatus="unknown",permissionStatus="unknown",
                        **probe.pair(e,n,v,bw,bn,nested)))
    verify()
    if geo.stage.file_hash(sp)!=fixed["stations"] or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    result=dict(schema="phase5-observation-point-probes-v1",head=head,contactSha256=CONTACT_SHA,operatorSha256=probe.REPORT_SHA,
        inputSha256=dict(fixed,B3E=probe.E_SHA),gapLimitM=GAP,maxOptions=TOP,untestedArtworkMatches=44,
        artworkRows=rows,stationCases=cases,screening=screening,
        optionStatusCounts=dict(Counter(o["status"] for o in all_options)),
        roundTripCount=sum(p["roundTripResearchPath"] for c in cases for p in c["pairs"]),
        elapsedSeconds=time.perf_counter()-t,missionEligible=False,publicProposal=None,status="diagnostics-only",
        license="ODbL-1.0",attribution=geo.ATTRIBUTION,
        limitations=["20m is a research cutoff, not visibility; no connector edge or gap travel time",
                     "only nearest three vertices, only selected tagged ways screened, missing data and level separation unresolved",
                     "incident footway is not a permitted standing location; visibility, permission, station access unknown",
                     "parking and other non-landmark goals excluded; no real-world mission or public proposal"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in result.items() if k not in ("artworkRows","stationCases")},ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
