"""Fixed B2/B3 station contact ledger; proximity never proves station ownership."""
import argparse
from collections import Counter
from contextlib import ExitStack
import importlib.util
import json
from pathlib import Path

spec=importlib.util.spec_from_file_location("geo",Path(__file__).with_name("geodata-inspect.py"))
geo=importlib.util.module_from_spec(spec)
spec.loader.exec_module(geo)
VARIANTS=("B2","B3")


def build(stations, contacts, graphs):
    ids={s["id"] for s in stations}
    if len(ids)!=len(stations):
        raise ValueError("duplicate station")
    seen=set()
    by_station={sid:[] for sid in ids}
    for row in contacts:
        v,n=row["variant"],row["nodeId"]
        candidates=row["stationCandidates"]
        if (v not in graphs or type(n) is not int or n<=0 or (v,n) in seen
                or not candidates or len(set(candidates))!=len(candidates) or not set(candidates)<=ids
                or row["missionEligible"] is not False):
            raise ValueError("invalid contact identity")
        seen.add((v,n))
        present=graphs[v].execute("SELECT 1 FROM vertex WHERE node_id=?",(n,)).fetchone() is not None
        for sid in candidates:
            by_station[sid].append(dict(variant=v,entranceNodeId=n,railway=row["railway"],
                stationAssociation="proximity-hint",entranceOwnership="unknown",
                graphVertexPresent=present,contactStatus=row["status"],
                connectionStatus="proximity-hint",permissionStatus="unknown",
                evidenceSource="fixed-entrance-contact-hints",missionEligible=False))
    output=[]
    for sid in sorted(ids):
        hints=sorted(by_station[sid],key=lambda r:(r["variant"],r["entranceNodeId"]))
        output.append(dict(stationId=sid,stationMatchStatus="unknown",
            connectionStatus="proximity-hint" if hints else "unknown",
            unconnectedReason="explicit-station-and-entrance-evidence-missing" if hints else "no-proximity-candidate",
            candidates=hints,researchConnectedCount=0,missionEligible=False))
    return output


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    p.add_argument("output",type=Path)
    a=p.parse_args()
    root=a.root.resolve(strict=True)
    if not a.output.is_absolute():
        raise ValueError("absolute output path required")
    out=a.output.parent.resolve(strict=True)/a.output.name
    geo.stage.separate(geo.REPO,out)
    if out.exists() or out.is_symlink():
        raise ValueError("new output required")
    if geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    e=geo.evidence("entrance-contact")
    road=geo.evidence("road-variants")
    if e["roadReportSha256"]!=road["reportSha256"] or e["stagingSha256"]!=road["stagingSha256"]:
        raise ValueError("evidence chain mismatch")
    sp=geo.REPO/"data/keihan-3way/stations.json"
    if geo.stage.file_hash(sp)!=road["stationSha256"]:
        raise ValueError("station snapshot mismatch")
    stations=json.loads(sp.read_text(encoding="utf-8"))
    if len(stations)!=59:
        raise ValueError("expected fixed 59 stations")
    contacts=geo.read_rows(root,"entrance-contact-hints.jsonl",e["outputSha256"])
    if len(contacts)!=e["outputRows"]:
        raise ValueError("contact count mismatch")
    with ExitStack() as stack:
        graphs={}
        for v in VARIANTS:
            sha=e["variantSha256"][v]
            if sha!=road["variants"][v]["sqliteSha256"]:
                raise ValueError("graph hash mismatch")
            subset=[r for r in contacts if r["variant"]==v]
            if dict(Counter(r["status"] for r in subset))!=e["variants"][v]["statusCounts"]:
                raise ValueError("contact totals mismatch")
            graphs[v]=stack.enter_context(geo.read_db(geo.locate(root,v+".sqlite",sha),sha))
        rows=build(stations,contacts,graphs)
    geo.locate(root,"entrance-contact-hints.jsonl",e["outputSha256"])
    if geo.stage.file_hash(sp)!=road["stationSha256"] or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    result=dict(schema="phase5-station-connection-ledger-baseline-v1",head=head,
        stationSha256=road["stationSha256"],contactSha256=e["outputSha256"],graphSha256=e["variantSha256"],
        stationCount=len(rows),stationStatusCounts=dict(Counter(r["connectionStatus"] for r in rows)),
        researchConnectedCount=0,stations=rows,status="diagnostics-only",missionEligible=False,
        license="ODbL-1.0",attribution=e["attribution"],
        limitations=["proximity only; no explicit station or entrance ownership evidence",
                     "same graph node presence is not an ownership or traversal proof",
                     "B2E/B3E and explicit evidence integration are later slices"])
    with out.open("x",encoding="utf-8") as stream:
        json.dump(result,stream,ensure_ascii=False,indent=2)
        stream.write("\n")
    print(json.dumps({k:v for k,v in result.items() if k!="stations"},ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
