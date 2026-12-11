"""Station-radius point search with semantic filters; no route inference."""
import argparse
from contextlib import ExitStack
import hashlib
import importlib.util
import json
import math
from pathlib import Path

spec=importlib.util.spec_from_file_location("semantic",Path(__file__).with_name("geodata-semantic-query.py"))
semantic=importlib.util.module_from_spec(spec)
spec.loader.exec_module(semantic)
geo=semantic.geo


def validate(q, stations):
    if not isinstance(q,dict) or q.keys()!={"queryId","snapshotId","scope","limit","filters"}:
        raise ValueError("invalid spatial query keys")
    scope=q["scope"]
    if not isinstance(scope,dict) or scope.keys()!={"stationIds","radiusM"}:
        raise ValueError("invalid spatial scope")
    ids=scope["stationIds"]
    if not isinstance(ids,list) or not ids or any(not isinstance(s,str) or s not in stations for s in ids) or len(set(ids))!=len(ids):
        raise ValueError("unknown or duplicate station")
    radius=scope["radiusM"]
    if type(radius) not in (int,float) or not math.isfinite(radius) or not 0<radius<=5000:
        raise ValueError("radius must be 0..5000 m")
    base=dict(q,scope="all")
    semantic.validate(base)
    return base,sorted(ids),radius


def search(db,attrs,states,adj,stations,q):
    base,ids,radius=validate(q,stations)
    groups=[]
    for sid in ids:
        s=stations[sid]
        candidates=geo.near_points(db,s["lng"],s["lat"],radius)
        result=semantic.search(candidates,attrs,states,adj,base,
            sort_key=lambda x:(geo.distance(s["lng"],s["lat"],x["geometry"]["lon"],x["geometry"]["lat"]),x["osmType"],x["osmId"]))
        result.pop("query")
        result["limitations"]=["point candidates within spherical radius only; no route, station ownership or legal traversal",
            "areas excluded from radius search; no-known-match is not a verified negative"]
        groups.append(dict(stationId=sid,**result))
    return dict(query=q,groups=groups,stationCount=len(groups),limitPerStation=q["limit"],
        status="research-only",missionEligible=False,
        limitations=["counts and limits are per station; same typed POI may occur in multiple groups",
                     "straight-line distance only, never substituted for route distance"])


def fixed_snapshot():
    return dict(semantic.snapshot(),stations=geo.evidence("acquisition")["source"]["stationSha256"])


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    p.add_argument("--snapshot",action="store_true")
    p.add_argument("--query",type=Path)
    a=p.parse_args()
    if a.snapshot==bool(a.query):
        p.error("choose --snapshot or --query")
    fixed=fixed_snapshot()
    sid=hashlib.sha256(json.dumps(fixed,sort_keys=True,separators=(",",":")).encode()).hexdigest()
    if a.snapshot:
        print(json.dumps(dict(snapshotId=sid,inputSha256=fixed),indent=2))
        return
    q=json.loads(a.query.read_text(encoding="utf-8"))
    if q.get("snapshotId")!=sid:
        raise ValueError("snapshot mismatch")
    root=a.root.resolve(strict=True)
    sp=geo.REPO/"data/keihan-3way/stations.json"
    if geo.stage.file_hash(sp)!=fixed["stations"]:
        raise ValueError("station snapshot mismatch")
    station_rows=json.loads(sp.read_text(encoding="utf-8"))
    stations={s["id"]:s for s in station_rows}
    if len(station_rows)!=59 or len(stations)!=59:
        raise ValueError("expected fixed 59 stations")
    validate(q,stations)
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    if geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("clean checkout required")
    attrs,states,adj=geo.attributes(root)
    with ExitStack() as stack:
        points=stack.enter_context(geo.read_db(geo.locate(root,"node-search.sqlite",fixed["points"]),fixed["points"]))
        result=search(points,attrs,states,adj,stations,q)
    for name,key in (("attribute-candidates.jsonl","initialAttributes"),("target-attribute-candidates.jsonl","additionalAttributes")):
        geo.locate(root,name,fixed[key])
    if geo.stage.file_hash(sp)!=fixed["stations"] or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    # Area hash is part of semantic snapshot identity; verify even though not queried.
    geo.locate(root,"poi-area.sqlite",fixed["areas"])
    print(json.dumps(dict(schema="phase5-geodata-spatial-query-v1",head=head,snapshotId=sid,inputSha256=fixed,**result),ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
