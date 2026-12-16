"""Fixed bounded Uji extension; retain the previous three negative-control candidates."""
import argparse
from collections import Counter
from contextlib import ExitStack
import json
from pathlib import Path
import time
import importlib.util

BASE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("obs",BASE/"observation-point-probes.py")
obs=importlib.util.module_from_spec(spec)
spec.loader.exec_module(obs)
geo=obs.geo
probe=obs.probe
SID="kh_uji"
LIMIT=10
PRIOR_SHA="e6412cb880034c8de43413a5a5c22b376b1502f5cb2afa6459bfb63d4b7b307c"

def select(points,station,excluded):
    candidates=[]
    for k,n,tags,geom in geo.near_points(points,station["lng"],station["lat"],1000):
        if k=="n" and n not in excluded and obs.landmark(tags):
            candidates.append((n,tags,geom))
    return candidates[:LIMIT],len(candidates)

def previous_matches(old,rows,pairs):
    if len(rows)<len(old["selected"]):
        raise ValueError("prior selection missing")
    for a,b in zip(old["selected"],rows):
        if a!=b:
            raise ValueError("prior observation evidence differs")
    by={(p["poiNodeId"],p["startNodeId"],p["observationNodeId"]):p for p in pairs}
    for p in old["pairs"]:
        if by.get((p["poiNodeId"],p["startNodeId"],p["observationNodeId"]))!=p:
            raise ValueError("prior route differs")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for n in ("prior","operator","graph","output"):
        p.add_argument(n,type=Path)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    a=p.parse_args()
    paths=(a.prior,a.operator,a.graph)
    if not all(x.is_absolute() for x in (*paths,a.output,a.root)) or any(x.resolve(strict=True)!=x for x in paths):
        raise ValueError("absolute nonsymlink inputs")
    root=a.root.resolve(strict=True)
    out=a.output.parent.resolve(strict=True)/a.output.name
    for x in (root,geo.REPO,*paths):geo.stage.separate(x,out)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    def verify():
        for path,digest in zip(paths,(PRIOR_SHA,probe.REPORT_SHA,probe.E_SHA)):
            if geo.stage.file_hash(path)!=digest:raise ValueError("fixed input mismatch")
    verify()
    prior=json.loads(a.prior.read_text(encoding="utf-8"))
    operator=json.loads(a.operator.read_text(encoding="utf-8"))
    fixed=obs.contact.rq.snapshot()
    if prior["inputSha256"]!=dict(fixed,B3E=probe.E_SHA) or prior["missionEligible"] is not False:
        raise ValueError("prior scope")
    old=next(c for c in prior["stationCases"] if c["stationId"]==SID)
    starts=probe.select_starts(operator)
    excluded={h["entranceNodeId"] for hs in starts.values() for h in hs}
    if len(starts[SID])!=1:raise ValueError("fixed start count")
    sp=geo.REPO/"data/keihan-3way/stations.json"
    if geo.stage.file_hash(sp)!=fixed["stations"]:raise ValueError("station snapshot")
    stations={s["id"]:s for s in json.loads(sp.read_text(encoding="utf-8"))}
    if len(stations)!=59:raise ValueError("fixed station count")
    t=time.perf_counter()
    rows=[];pairs=[]
    with ExitStack() as stack:
        def db(name,key):return stack.enter_context(geo.read_db(geo.locate(root,name,fixed[key]),fixed[key]))
        src=db("staging.sqlite","staging")
        points=db("node-search.sqlite","points")
        b3=db("B3.sqlite","B3")
        graph=stack.enter_context(geo.read_db(a.graph,probe.E_SHA))
        bw,bn,nested=obs.routing.restriction_members(src)
        selected,total=select(points,stations[SID],excluded)
        for n,tags,geom in selected:
            options=[obs.observation(src,graph,n,v,dist,bw,bn) for dist,v in obs.vertex_options(graph,geom["lon"],geom["lat"]) if v not in excluded]
            rows.append(dict(stationId=SID,poiNodeId=n,name=tags.get("name:ja") or tags.get("name"),variant="B3E",options=options,missionEligible=False))
        screening=obs.screen(src,[o for row in rows for o in row["options"]])
        h=starts[SID][0];n=h["entranceNodeId"]
        member=src.execute("SELECT member_kind,member_id,role FROM relation_member WHERE relation_id=? AND ordinal=?",(h["relationOsmId"],h["memberOrdinal"])).fetchone()
        if member!=("n",n,"") or not probe.present(graph,n) or probe.present(b3,n):raise ValueError("fixed start mismatch")
        for row in rows:
            for o in row["options"]:
                if o["status"]!="no-mapped-way-conflict-found":continue
                v=o["observationNodeId"]
                pairs.append(dict(startNodeId=n,poiNodeId=row["poiNodeId"],observationNodeId=v,stationOwnership="unknown",
                    visibilityStatus="unknown",permissionStatus="unknown",**probe.pair(graph,n,v,bw,bn,nested)))
    previous_matches(old,rows,pairs)
    verify()
    if geo.stage.file_hash(sp)!=fixed["stations"] or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    result=dict(schema="phase5-f-uji-bounded-observations-v1",head=head,priorSha256=PRIOR_SHA,operatorSha256=probe.REPORT_SHA,
        inputSha256=dict(fixed,B3E=probe.E_SHA),stationId=SID,candidateLimit=LIMIT,matchingLandmarks=total,
        untestedLandmarks=total-len(rows),selected=rows,pairs=pairs,screening=screening,
        optionStatusCounts=dict(Counter(o["status"] for row in rows for o in row["options"])),
        directionStatusCounts=dict(Counter(p[k]["status"] for p in pairs for k in ("outbound","returnRoute"))),
        roundTripCount=sum(p["roundTripResearchPath"] for p in pairs),priorMatched=True,
        elapsedSeconds=time.perf_counter()-t,missionEligible=False,publicProposal=None,
        limitations=["fixed first ten named landmark candidates within 1000m, no search until success",
            "same 20m and three observation vertices; all surviving options tested; no invented connector",
            "station ownership, sightline, permission and actual walking unknown; no formal mission"])
    with out.open("x",encoding="utf-8") as f:json.dump(result,f,ensure_ascii=False,indent=2);f.write("\n")
    print(json.dumps({k:v for k,v in result.items() if k not in ("selected","pairs")},ensure_ascii=False,indent=2))

if __name__=="__main__":main()
