"""Inspect exact entrance membership of staged station-like relations; do not infer ownership."""
import argparse
from collections import Counter,defaultdict
import importlib.util
import json
from pathlib import Path

BASE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("geo",BASE/"geodata-inspect.py")
geo=importlib.util.module_from_spec(spec)
spec.loader.exec_module(geo)
LEDGER_SHA="fd7b8f5bcae71eab1e13462e968cf8b589344011b77295cd4f09271697d50fe3"
LEDGER_BYTES=616851
LEDGER_HEAD="9534ba99d999227836b4f0c8ea8021e9164f9619"
RAIL={"station","halt","tram_stop"}
PT={"stop_area","stop_area_group","station"}


def station_like(tags):
    return (tags.get("public_transport") in PT or tags.get("railway") in RAIL
            or tags.get("type")=="site" and tags.get("site")=="railway")


def inspect(src,stations,ledger):
    station_ids={s["id"] for s in stations}
    if len(station_ids)!=len(stations):
        raise ValueError("duplicate fixed station")
    by_station={}
    entrances=set()
    for row in ledger:
        sid=row["stationId"]
        if sid not in station_ids or sid in by_station or row["missionEligible"] is not False:
            raise ValueError("invalid ledger station")
        nodes=set()
        for c in row["candidates"]:
            n=c["entranceNodeId"]
            if (type(n) is not int or n<=0 or c["missionEligible"] is not False
                    or c["stationAssociation"]!="proximity-hint"):
                raise ValueError("invalid ledger entrance")
            nodes.add(n)
        by_station[sid]=nodes
        entrances.update(nodes)
    if set(by_station)!=station_ids:
        raise ValueError("incomplete ledger")
    links=defaultdict(list)
    # One bounded parameter set for the 469 fixed entrance candidates. Chunk for general tests.
    ids=sorted(entrances)
    for i in range(0,len(ids),400):
        batch=ids[i:i+400]
        placeholders=",".join("?" for _ in batch)
        sql=("SELECT m.member_id,m.relation_id,m.ordinal,m.role,r.tags_json "
            "FROM relation_member m JOIN relation r ON r.id=m.relation_id "
            "WHERE m.member_kind='n' AND m.member_id IN ("+placeholders+") "
            "ORDER BY m.member_id,m.relation_id,m.ordinal")
        for node,rel,ordinal,role,raw in src.execute(sql,batch):
            tags=json.loads(raw)
            if station_like(tags):
                links[node].append(dict(entranceNodeId=node,relationOsmType="relation",relationOsmId=rel,
                    memberOrdinal=ordinal,memberRole=role,relationTags=tags,
                    basis="exact-direct-relation-member",stationAssociation="unknown",
                    entranceOwnership="unverified-member-role",missionEligible=False))
    output=[]
    for sid in sorted(station_ids):
        candidates=[link for n in sorted(by_station[sid]) for link in links[n]]
        output.append(dict(stationId=sid,entranceCandidateCount=len(by_station[sid]),
            relationHints=candidates,relationHintCount=len(candidates),stationMatchStatus="unknown",
            connectionStatus="proximity-hint" if by_station[sid] else "unknown",
            researchConnectedCount=0,missionEligible=False))
    return output,dict(uniqueEntranceCount=len(entrances),entrancesWithDirectStationLikeMembership=sum(bool(links[n]) for n in entrances),
        stationsWithRelationHints=sum(bool(r["relationHints"]) for r in output))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("ledger",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    a=p.parse_args()
    if not all(x.is_absolute() for x in (a.ledger,a.output,a.root)) or a.ledger.is_symlink():
        raise ValueError("absolute input/output paths required")
    root=a.root.resolve(strict=True)
    lp=a.ledger.resolve(strict=True)
    out=a.output.parent.resolve(strict=True)/a.output.name
    for x in (root,geo.REPO,lp):
        geo.stage.separate(x,out)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    geo.stage.run_git(geo.REPO,"merge-base","--is-ancestor",LEDGER_HEAD,head)
    def read_ledger():
        if lp.stat().st_size!=LEDGER_BYTES or geo.stage.file_hash(lp)!=LEDGER_SHA:
            raise ValueError("fixed ledger mismatch")
        return json.loads(lp.read_text(encoding="utf-8"))
    ledger=read_ledger()
    road=geo.evidence("road-variants")
    contact=geo.evidence("entrance-contact")
    if (ledger["head"]!=LEDGER_HEAD or ledger["stationSha256"]!=road["stationSha256"]
            or ledger["contactSha256"]!=contact["outputSha256"] or ledger["graphSha256"]!=contact["variantSha256"]
            or ledger["missionEligible"] is not False or ledger["stationCount"]!=59 or len(ledger["stations"])!=59):
        raise ValueError("ledger evidence mismatch")
    sp=geo.REPO/"data/keihan-3way/stations.json"
    if geo.stage.file_hash(sp)!=road["stationSha256"]:
        raise ValueError("station hash mismatch")
    stations=json.loads(sp.read_text(encoding="utf-8"))
    if len(stations)!=59:
        raise ValueError("fixed 59 stations required")
    with geo.read_db(geo.locate(root,"staging.sqlite",road["stagingSha256"]),road["stagingSha256"]) as src:
        rows,metrics=inspect(src,stations,ledger["stations"])
    if metrics["uniqueEntranceCount"]!=469:
        raise ValueError("fixed entrance count mismatch")
    read_ledger()
    if geo.stage.file_hash(sp)!=road["stationSha256"] or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    report=dict(schema="phase5-station-relation-audit-v1",head=head,ledgerSha256=LEDGER_SHA,
        stationSha256=road["stationSha256"],stagingSha256=road["stagingSha256"],
        stationCount=len(rows),**metrics,stations=rows,researchConnectedCount=0,
        status="diagnostics-only",missionEligible=False,license="ODbL-1.0",attribution=contact["attribution"],
        limitations=["exact direct membership is an OSM relation hint, not verified entrance ownership",
            "station-like relation selection does not establish fixed-station identity; no connection promoted",
            "no recursive relation traversal, name matching, snapping, permission or route guarantee"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in report.items() if k!="stations"},ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
