"""Bounded B3E paths from fixed station entrance hints to exact POI nodes."""
import argparse
from collections import Counter
from contextlib import ExitStack
import importlib.util
import json
from pathlib import Path
import time

BASE=Path(__file__).resolve().parent
def load(name):
    spec=importlib.util.spec_from_file_location(name,BASE/(name+".py"))
    m=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m
geo=load("geodata-inspect")
routing=load("foot-bounded-route")
REPORT_SHA="bfde1940770e63d2bc300a08925979ab06189ab1862505df5de7a4016dc161d1"
REPORT_HEAD="f09bf99e0fb24474835f04cb9b7699ebcb037a7a"
E_SHA="d0fc37986b85b5e532a0112665249f530d6bc3596366f6c3605f97cd48bc31bf"
# Official station pages establish the operator and station number only.
SCOPE={
    "kh_gion_shijo":dict(count=9,relationId=11582213,officialRef="KH39",osmRef="KH39",
        officialUrl="https://www.keihan.co.jp/traffic/station/162/info.html"),
    "kh_rokujizo":dict(count=2,relationId=10242017,officialRef="KH73",osmRef="KH73",
        officialUrl="https://www.keihan.co.jp/traffic/station/314/info.html"),
    "kh_uji":dict(count=1,relationId=5736631,officialRef="KH77",osmRef=None,
        officialUrl="https://www.keihan.co.jp/traffic/station/310/info.html"),
}
RADIUS=1000
GOALS=3


def present(db,n):
    return db.execute("SELECT 1 FROM vertex WHERE node_id=?",(n,)).fetchone() is not None


def select_starts(report):
    out={}
    seen=set()
    for s in report["stations"]:
        sid=s["stationId"]
        if sid in seen or s["missionEligible"] is not False or s["researchConnectedCount"]!=0 or s["stationMatchStatus"]!="unknown":
            raise ValueError("invalid station scope")
        seen.add(sid)
        for h in s["hints"]:
            if h["identityStatus"]!="name-operator-hint":
                continue
            if sid not in SCOPE or h["relationOsmId"]!=SCOPE[sid]["relationId"] or h["reference"]!=SCOPE[sid]["osmRef"] or (
                h["memberRole"]!="" or h["ownershipStatus"]!="unverified-member-role" or
                h["graphVertexPresent"]!={"B3":False,"B3E":True} or h["missionEligible"] is not False or
                h["nameMatched"] is not True or h["operatorMatched"] is not True or
                h["entranceNodeTagHint"] is not True or h["matchingOperators"]!=["keihan"] or h["otherKnownOperator"] is not False):
                raise ValueError("fixed start hint mismatch")
            out.setdefault(sid,[]).append(h)
    if len(seen)!=59 or set(out)!=set(SCOPE) or any(len(out[k])!=v["count"] for k,v in SCOPE.items()):
        raise ValueError("fixed station hint counts mismatch")
    nodes=[h["entranceNodeId"] for hs in out.values() for h in hs]
    if any(type(n) is not int or n<=0 for n in nodes) or len(set(nodes))!=12:
        raise ValueError("fixed unique start mismatch")
    return {k:sorted(v,key=lambda h:h["entranceNodeId"]) for k,v in out.items()}


def goals(graph,candidates,excluded):
    # Same three goals for every start at a station, selected before routing.
    # Retain nonmatches/absence, never snap. Obvious sensitive tags are excluded,
    # but absence of these tags does not establish permission or suitability.
    result=[]
    for k,n,tags,geometry in candidates:
        if k!="n" or n in excluded or not present(graph,n):
            continue
        if (tags.get("amenity") in {"school","university","kindergarten","hospital","clinic","social_facility","prison","police"}
            or tags.get("access") in {"private","no","customers","permit"}
            or tags.get("railway") in {"subway_entrance","train_station_entrance","station_entrance"} or "entrance" in tags):
            continue
        result.append(dict(osmType="node",osmId=n,name=tags.get("name:ja") or tags.get("name"),
                           tags=tags,geometry=geometry,missionEligible=False))
        if len(result)==GOALS:
            break
    return result


def pair(graph,start,goal,ways,nodes,nested):
    if nested:
        out=back=dict(status="nested-restriction-unsupported",visited=0)
    else:
        out=routing.route(graph,start,goal,ways,nodes)
        back=routing.route(graph,goal,start,ways,nodes)
    return dict(outbound=out,returnRoute=back,
        roundTripResearchPath=out["status"]==back["status"]=="research-path-found",
        missionEligible=False)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("operator_report",type=Path)
    p.add_argument("entrance_graph",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    a=p.parse_args()
    if not all(x.is_absolute() for x in (a.operator_report,a.entrance_graph,a.output,a.root)) or any(x.is_symlink() for x in (a.operator_report,a.entrance_graph)):
        raise ValueError("absolute nonsymlink paths required")
    root=a.root.resolve(strict=True)
    out=a.output.parent.resolve(strict=True)/a.output.name
    for x in (root,geo.REPO,a.operator_report.resolve(strict=True),a.entrance_graph.resolve(strict=True)):
        geo.stage.separate(x,out)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    geo.stage.run_git(geo.REPO,"merge-base","--is-ancestor",REPORT_HEAD,head)
    if geo.stage.file_hash(a.operator_report)!=REPORT_SHA or a.operator_report.stat().st_size!=54492:
        raise ValueError("fixed operator report mismatch")
    report=json.loads(a.operator_report.read_text(encoding="utf-8"))
    road=geo.evidence("road-variants")
    pts=geo.evidence("node-search")
    sp=geo.REPO/"data/keihan-3way/stations.json"
    if (report["schema"]!="phase5-station-operator-evidence-v1" or report["head"]!=REPORT_HEAD or
        report["status"]!="diagnostics-only" or report["missionEligible"] is not False or report["researchConnectedCount"]!=0 or
        report["stationCount"]!=59 or report["hintCount"]!=66 or
        report["stagingSha256"]!=road["stagingSha256"] or pts["stagingSha256"]!=road["stagingSha256"] or
        report["stationSha256"]!=road["stationSha256"] or geo.stage.file_hash(sp)!=road["stationSha256"] or
        report["graphSha256"]!={"B3":road["variants"]["B3"]["sqliteSha256"],"B3E":E_SHA}):
        raise ValueError("fixed source mismatch")
    stations={s["id"]:s for s in json.loads(sp.read_text(encoding="utf-8"))}
    if len(stations)!=59 or any(stations[s]["company"]!="keihan" for s in SCOPE):
        raise ValueError("fixed board mismatch")
    starts=select_starts(report)
    excluded={h["entranceNodeId"] for hs in starts.values() for h in hs}
    records=[]
    begin=time.perf_counter()
    with ExitStack() as stack:
        def db(name,sha):
            return stack.enter_context(geo.read_db(geo.locate(root,name,sha),sha))
        src=db("staging.sqlite",road["stagingSha256"])
        points=db("node-search.sqlite",pts["sqliteSha256"])
        graph=stack.enter_context(geo.read_db(a.entrance_graph.resolve(strict=True),E_SHA))
        b3=db("B3.sqlite",report["graphSha256"]["B3"])
        ways,nodes,nested=routing.restriction_members(src)
        for sid,hs in sorted(starts.items()):
            st=stations[sid]
            selected=goals(graph,geo.near_points(points,st["lng"],st["lat"],RADIUS),excluded)
            row=dict(stationId=sid,officialStationEvidence=SCOPE[sid],stationOwnership="unknown",
                     startCount=len(hs),goals=selected,pairs=[],missionEligible=False)
            for h in hs:
                n=h["entranceNodeId"]
                member=src.execute("SELECT member_kind,member_id,role FROM relation_member WHERE relation_id=? AND ordinal=?",
                    (h["relationOsmId"],h["memberOrdinal"])).fetchone()
                if member!=("n",n,"") or present(b3,n) or not present(graph,n):
                    raise ValueError("fixed direct member or graph mismatch")
                for g in selected:
                    t=time.perf_counter()
                    row["pairs"].append(dict(startNodeId=n,goalNodeId=g["osmId"],stationOwnership="unknown",
                        startBasis="name-operator-entrance-node-hint; member role empty",**pair(graph,n,g["osmId"],ways,nodes,nested),
                        elapsedSeconds=time.perf_counter()-t))
            records.append(row)
    if geo.stage.file_hash(a.operator_report)!=REPORT_SHA or geo.stage.file_hash(sp)!=road["stationSha256"] or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    pairs=[p for r in records for p in r["pairs"]]
    result=dict(schema="phase5-b3e-station-poi-probes-v1",head=head,operatorReportSha256=REPORT_SHA,
        inputSha256=dict(staging=road["stagingSha256"],stations=road["stationSha256"],points=pts["sqliteSha256"],B3=report["graphSha256"]["B3"],B3E=E_SHA),
        officialStationSourcesCheckedDate="2026-12-12",stationCount=3,startCount=12,pairCount=len(pairs),directionCount=2*len(pairs),
        radiusM=RADIUS,maxGoalsPerStation=GOALS,maxDistanceM=routing.MAX_DISTANCE_M,maxVisitedVertices=routing.MAX_VISITS,
        assumedWalkMps=routing.WALK_MPS,nestedRestrictionIds=len(nested),
        directionStatusCounts=dict(Counter(p[k]["status"] for p in pairs for k in ("outbound","returnRoute"))),
        roundTripPathCount=sum(p["roundTripResearchPath"] for p in pairs),
        stationsWithRoundTrip=sorted(r["stationId"] for r in records if any(p["roundTripResearchPath"] for p in r["pairs"])),
        elapsedSeconds=time.perf_counter()-begin,cases=records,status="diagnostics-only",missionEligible=False,
        license="ODbL-1.0",attribution=geo.ATTRIBUTION,
        limitations=["official pages verify station names/operator/numbers only; no independent OSM node ownership confirmation",
                     "all 12 starts are research hints with empty member roles; not station-to-exit paths",
                     "up to 3 exact POI nodes per station; fixed radius and deterministic order, no snapping",
                     "both directions tested on undirected trial graph; no real directional access, permission, gate or safety guarantee",
                     "missing goals, bounds and failures retained; no F5/F8 completion or mission eligibility"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in result.items() if k!="cases"},ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
