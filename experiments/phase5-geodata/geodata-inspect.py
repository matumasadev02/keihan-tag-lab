"""Read-only research CLI for fixed Phase 5 snapshots, not a mission or routing API."""
import argparse
from contextlib import contextmanager
import importlib.util
import json
import math
from pathlib import Path
import sqlite3

spec=importlib.util.spec_from_file_location("hierarchy",Path(__file__).with_name("wikidata-hierarchy.py"))
hierarchy=importlib.util.module_from_spec(spec)
spec.loader.exec_module(hierarchy)
stage=hierarchy.stage
ROOT=Path.home()/"keihan-tag-geodata"
REPO=Path(__file__).resolve().parents[2]
BASE=Path(__file__).resolve().parent
PRESENT=hierarchy.PRESENT
ATTRIBUTION="OpenStreetMap contributors; https://www.openstreetmap.org/copyright"


def evidence(name):
    return json.loads((BASE/(name+"-evidence-2026-12-11.json")).read_text(encoding="utf-8"))


def locate(root,name,sha):
    for p in sorted(root.glob("*/"+name)):
        if p.is_file() and not p.is_symlink() and not p.parent.is_symlink() and stage.file_hash(p)==sha:
            return p.resolve()
    raise ValueError("fixed file not found: "+name)


@contextmanager
def read_db(path,sha):
    def verify():
        for suffix in ("-wal","-shm","-journal"):
            p=Path(str(path)+suffix)
            if p.exists() or p.is_symlink():
                raise ValueError("database has sidecar")
        if stage.file_hash(path)!=sha:
            raise ValueError("fixed database changed")
    verify()
    db=sqlite3.connect(path.as_uri()+"?mode=ro",uri=True)
    try:
        db.execute("PRAGMA query_only=ON")
        yield db
    finally:
        db.close()
        verify()


def read_rows(root,name,sha):
    p=locate(root,name,sha)
    with p.open(encoding="utf-8") as f:
        rows=[json.loads(line) for line in f]
    if stage.file_hash(p)!=sha:
        raise ValueError("fixed JSONL changed")
    return rows


def attributes(root):
    a=evidence("attribute")
    b=evidence("target-attribute")
    if b["initialAttributeSha256"]!=a["outputSha256"]:
        raise ValueError("attribute evidence mismatch")
    initial=read_rows(root,"attribute-candidates.jsonl",a["outputSha256"])
    additional=read_rows(root,"target-attribute-candidates.jsonl",b["outputSha256"])
    coverage=hierarchy.target.coverage(initial,additional)
    if any(coverage[k]!=b[k] for k in coverage):
        raise ValueError("attribute coverage differs")
    states,adj,_,_=hierarchy.make_graph(initial+additional)
    return {x["qid"]:x for x in initial+additional},states,adj


def names(row):
    return list(row.get("labels",{}).values())+[v for group in row.get("aliases",{}).values() for v in group]


def label(q,attrs):
    return attrs.get(q,{}).get("labels",{}).get("ja") or attrs.get(q,{}).get("labels",{}).get("en") or q


def claims(row,p):
    return [c for c in row.get("properties",{}).get(p,[]) if c["status"]=="direct-item-unverified"
            and c["rank"] in ("normal","preferred") and c["targetQid"] is not None]


def distance(x,y,u,v):
    a,b=math.radians(y),math.radians(v)
    h=math.sin((a-b)/2)**2+math.cos(a)*math.cos(b)*math.sin(math.radians(x-u)/2)**2
    return 2*6371008.8*math.asin(math.sqrt(min(1,max(0,h))))


def near_points(db,lon,lat,radius):
    if not (0<radius<=5000 and -80<lat<80 and -180<lon<180):
        raise ValueError("local radius must be 0 < r <= 5000 metres")
    d=math.degrees(radius/6371008.8)
    w=d/math.cos(math.radians(abs(lat)+d))
    if not -180<lon-w<=lon+w<180:
        raise ValueError("longitude wrap unsupported")
    rows=[]
    for oid,x,y,tags in db.execute("""SELECT c.id,c.lon,c.lat,c.tags_json
        FROM candidate_rtree r JOIN candidate c ON c.id=r.id
        WHERE r.max_lon>=? AND r.min_lon<=? AND r.max_lat>=? AND r.min_lat<=?""",
        (lon-w,lon+w,lat-d,lat+d)):
        dist=distance(lon,lat,x,y)
        if dist<=radius:
            rows.append((dist,oid,x,y,tags))
    for dist,oid,x,y,tags in sorted(rows,key=lambda r:(r[0],r[1])):
        yield "n",oid,json.loads(tags),dict(lon=x,lat=y,straightLineDistanceM=round(dist,3))


def all_candidates(points,areas):
    for oid,x,y,tags in points.execute("SELECT id,lon,lat,tags_json FROM candidate ORDER BY id"):
        yield "n",oid,json.loads(tags),dict(lon=x,lat=y)
    for k,oid,tags,x0,x1,y0,y1 in areas.execute("""SELECT a.kind,a.osm_id,a.tags_json,b.min_x,b.max_x,b.min_y,b.max_y
        FROM area_candidate a JOIN area_bbox b ON a.id=b.id
        WHERE a.boundary_status='bbox-contained' ORDER BY a.kind,a.osm_id"""):
        yield k,oid,json.loads(tags),dict(bbox=[x0/1e7,y0/1e7,x1/1e7,y1/1e7])


def match(tags,attrs,states,adj,keyword=None,tag=None,class_qids=None):
    if tag and tags.get(tag[0])!=tag[1]:
        return None
    q=tags.get("wikidata")
    row=attrs.get(q,{})
    evidence=[]
    if keyword:
        k=keyword.casefold()
        if any(k in str(v).casefold() for key,v in tags.items() if key=="name" or key.startswith("name:") or key in ("alt_name","official_name")):
            evidence.append("OSM name")
        if any(k in n.casefold() for n in names(row)):
            evidence.append("Wikidata label/alias")
        for p in ("P180","P547"):
            if any(k in n.casefold() for c in claims(row,p) for n in names(attrs.get(c["targetQid"],{}))):
                evidence.append(p+" target label/alias")
        if not evidence:
            return None
    if class_qids is not None:
        reached,_,cut,exhausted=hierarchy.reach(q,adj,states)
        hits=set(reached)&class_qids
        if not hits:
            return None
        evidence.extend("class:"+v+":P279-depth="+str(reached[v]) for v in sorted(hits))
        if cut or exhausted:
            evidence.append("bounded-search-incomplete")
    if tag:
        evidence.append("OSM tag:"+tag[0]+"="+tag[1])
    return evidence


def search(candidates,attrs,states,adj,limit,**filters):
    total=0
    results=[]
    for kind,oid,tags,geometry in candidates:
        matches=match(tags,attrs,states,adj,**filters)
        if matches is None:
            continue
        total+=1
        if len(results)>=limit:
            continue
        q=tags.get("wikidata")
        row=attrs.get(q,{})
        props={p:[dict(qid=c["targetQid"],label=label(c["targetQid"],attrs),rank=c["rank"],
                  hasQualifiers=c["hasQualifiers"],responseStatus=states.get(c["targetQid"],"not-requested"))
                  for c in claims(row,p)] for p in ("P31","P279","P180","P547")}
        results.append(dict(osmType={"n":"node","w":"way","r":"relation"}[kind],osmId=oid,
            name=tags.get("name:ja") or tags.get("name") or (label(q,attrs) if q else None),
            wikidataQid=q,wikidataStatus=states.get(q,"not-requested" if q else "not-linked"),
            tags={k:v for k,v in tags.items() if k in ("name","name:ja","name:en","tourism","historic","amenity","leisure","artwork_type","wikidata","access","opening_hours","fee")},
            geometry=geometry,attributes=props,matchedBy=matches,missionEligible=False))
    return dict(totalMatches=total,returned=len(results),results=results)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=ROOT)
    sub=p.add_subparsers(dest="command",required=True)
    for name in ("near","find"):
        q=sub.add_parser(name)
        q.add_argument("--keyword")
        q.add_argument("--tag")
        group=q.add_mutually_exclusive_group()
        group.add_argument("--class-name")
        group.add_argument("--class-qid")
        q.add_argument("--limit",type=int,default=10)
        if name=="near":
            q.add_argument("--station",default="jr_kyoto")
            q.add_argument("--radius",type=float,default=1000)
    q=sub.add_parser("entity")
    q.add_argument("qid")
    q=sub.add_parser("frontier")
    q.add_argument("--limit",type=int,default=20)
    sub.add_parser("summary")
    args=p.parse_args()
    try:
        if hasattr(args,"limit") and not 1<=args.limit<=500:
            raise ValueError("limit must be 1..500")
        if args.command=="frontier":
            e=evidence("hierarchy")
            rows=read_rows(args.root,"frontier.jsonl",e["files"]["frontier.jsonl"]["sha256"])
            result=dict(total=len(rows),results=rows[:args.limit])
        elif args.command=="summary":
            result={}
            for key,name in (("node-search","node-search.sqlite"),("area","poi-area.sqlite"),("identity-indexed","poi-identity-links.sqlite")):
                e=evidence(key)
                path=locate(args.root,name,e["sqliteSha256"])
                result[key]=dict(file=str(path),bytes=path.stat().st_size,sha256=e["sqliteSha256"])
            result["attributeEntities"]=evidence("target-attribute")["combinedEntityStatusCounts"]
        else:
            attrs,states,adj=attributes(args.root)
            if args.command=="entity":
                if args.qid not in attrs:
                    raise ValueError("QID not in fixed attributes")
                reached,_,cut,exhausted=hierarchy.reach(args.qid,adj,states)
                result=dict(entity=attrs[args.qid],classes=[dict(qid=q,label=label(q,attrs),depth=d,status=states.get(q,"not-requested")) for q,d in reached.items()],
                            depthBoundReached=cut,visitBoundReached=exhausted)
            else:
                tag=tuple(args.tag.split("=",1)) if args.tag else None
                if tag and (len(tag)!=2 or not all(tag)):
                    raise ValueError("tag must be KEY=VALUE")
                if args.command=="find" and not any((args.keyword,tag,args.class_name,args.class_qid)):
                    raise ValueError("find requires a filter")
                class_qids=None
                if args.class_qid:
                    class_qids={args.class_qid}
                if args.class_name:
                    class_qids={q for q,row in attrs.items() if any(args.class_name.casefold() in n.casefold() for n in names(row))}
                filters=dict(keyword=args.keyword,tag=tag,class_qids=class_qids)
                e=evidence("node-search")
                with read_db(locate(args.root,"node-search.sqlite",e["sqliteSha256"]),e["sqliteSha256"]) as points:
                    if args.command=="near":
                        path=REPO/"data/keihan-3way/stations.json"
                        if stage.file_hash(path)!=evidence("acquisition")["source"]["stationSha256"]:
                            raise ValueError("station snapshot differs")
                        stations=json.loads(path.read_text(encoding="utf-8"))
                        station=next((s for s in stations if s["id"]==args.station),None)
                        if station is None:
                            raise ValueError("unknown station ID")
                        result=search(near_points(points,station["lng"],station["lat"],args.radius),attrs,states,adj,args.limit,**filters)
                        result["query"]=dict(stationId=args.station,radiusM=args.radius,scope="points only, spherical distance")
                    else:
                        a=evidence("area")
                        with read_db(locate(args.root,"poi-area.sqlite",a["sqliteSha256"]),a["sqliteSha256"]) as areas:
                            result=search(all_candidates(points,areas),attrs,states,adj,args.limit,**filters)
                        result["query"]=dict(scope="points and bbox-contained areas, no area distance")
        print(json.dumps(dict(**result,missionEligible=False,status="research-only",
            license="ODbL-1.0",attributeSourceLicense="CC0-1.0",attribution=ATTRIBUTION,
            limitations=["tagged identity and classification are unverified","no automatic deduplication, routing or access decision",
                         "no additional fetching or mission eligibility"]),ensure_ascii=False,indent=2))
    except (ValueError,OSError,sqlite3.Error) as exc:
        p.exit(2,str(exc)+"\n")


if __name__=="__main__":
    main()
