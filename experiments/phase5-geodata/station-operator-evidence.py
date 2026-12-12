"""Compare station/operator evidence in the fixed direct-member audit, without promotion."""
import argparse
from collections import Counter
from contextlib import ExitStack
import importlib.util
import json
from pathlib import Path
import unicodedata

BASE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("geo",BASE/"geodata-inspect.py")
geo=importlib.util.module_from_spec(spec)
spec.loader.exec_module(geo)
AUDIT_SHA="1dd82e9fbdd27355839cfbb4d02d25c1774828e7e1773e71b2a9045e864a959e"
AUDIT_HEAD="02bb73df130046c08f9bd2cb176c810d012672af"
E_SHA="d0fc37986b85b5e532a0112665249f530d6bc3596366f6c3605f97cd48bc31bf"
OPERATORS={"jr":{"JR西日本","西日本旅客鉄道","West Japan Railway Company","JR West"},
           "hankyu":{"阪急電鉄","Hankyu Railway"},
           "keihan":{"京阪電気鉄道","京阪電鉄","Keihan Electric Railway"}}
PREFIX={"jr":"JR","hankyu":"阪急","keihan":"京阪"}
OTHER={"京都市交通局","京都市営地下鉄","大阪市高速電気軌道","Osaka Metro","Kyoto Municipal Transportation Bureau"}


def norm(x):
    return unicodedata.normalize("NFKC",x).strip()


def name_base(x):
    x=norm(x)
    return x[:-1] if x.endswith("駅") else x


def board_name(s):
    n=name_base(s["name"])
    prefix=PREFIX[s["company"]]
    if n.startswith(prefix):
        n=n[len(prefix):]
    if n.endswith("("+prefix+")"):
        n=n[:-len(prefix)-2]
    return n


def classify(s,tags,role,nt):
    names={name_base(tags[k]) for k in ("name","name:ja") if isinstance(tags.get(k),str) and tags[k].strip()}
    name_match=board_name(s) in names
    ops={norm(x) for k in ("operator","operator:ja","operator:en")
         for x in tags.get(k,"").split(";") if x.strip()}
    known={company for company,aliases in OPERATORS.items() if ops&aliases}
    other=bool(ops&OTHER)
    company=s["company"]
    op_match=company in known
    if names and not name_match:
        status="name-mismatch"
    elif (known or other) and not op_match:
        status="operator-mismatch"
    elif not name_match or not op_match:
        status="identity-incomplete"
    elif len(known)>1 or other:
        status="shared-operator-hint"
    else:
        status="name-operator-hint"
    node_tag=(nt.get("railway") in ("subway_entrance","train_station_entrance","station_entrance")
              or nt.get("entrance") in ("yes","main","entrance","exit"))
    return dict(identityStatus=status,nameMatched=name_match,operatorMatched=op_match,
        matchingOperators=sorted(known),otherKnownOperator=other,
        memberRole=role,entranceNodeTagHint=node_tag,
        ownershipStatus="explicit-role-hint" if role=="entrance" and node_tag else "unverified-member-role",
        reference=tags.get("ref"),wikidataQid=tags.get("wikidata"),missionEligible=False)


def inspect(src,graphs,stations,audit):
    by={s["id"]:s for s in stations}
    if len(by)!=len(stations) or any(s["company"] not in OPERATORS for s in stations):
        raise ValueError("invalid fixed stations")
    seen=set()
    results=[]
    for st in audit:
        sid=st["stationId"]
        if sid not in by or sid in seen or st["missionEligible"] is not False or st["stationMatchStatus"]!="unknown":
            raise ValueError("invalid audit station")
        seen.add(sid)
        hints=[]
        for h in st["relationHints"]:
            n,r,ordinal=h["entranceNodeId"],h["relationOsmId"],h["memberOrdinal"]
            raw=src.execute("SELECT tags_json FROM node WHERE id=?",(n,)).fetchone()
            rel=src.execute("SELECT tags_json FROM relation WHERE id=?",(r,)).fetchone()
            member=src.execute("SELECT member_kind,member_id,role FROM relation_member WHERE relation_id=? AND ordinal=?",(r,ordinal)).fetchone()
            if raw is None or rel is None or json.loads(rel[0])!=h["relationTags"] or member!=("n",n,h["memberRole"]) or h["missionEligible"] is not False:
                raise ValueError("fixed member evidence mismatch")
            evidence=classify(by[sid],h["relationTags"],h["memberRole"],json.loads(raw[0]))
            membership={v:db.execute("SELECT 1 FROM vertex WHERE node_id=?",(n,)).fetchone() is not None for v,db in graphs.items()}
            hints.append(dict(entranceNodeId=n,relationOsmId=r,memberOrdinal=ordinal,graphVertexPresent=membership,**evidence))
        results.append(dict(stationId=sid,hints=hints,stationMatchStatus="unknown",researchConnectedCount=0,missionEligible=False))
    if seen!=set(by):
        raise ValueError("incomplete station audit")
    return results


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("audit",type=Path)
    p.add_argument("entrance_graph",type=Path,help="fixed B3E.sqlite")
    p.add_argument("output",type=Path)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    a=p.parse_args()
    if not all(x.is_absolute() for x in (a.audit,a.entrance_graph,a.output,a.root)) or any(x.is_symlink() for x in (a.audit,a.entrance_graph)):
        raise ValueError("absolute nonsymlink inputs required")
    root=a.root.resolve(strict=True)
    out=a.output.parent.resolve(strict=True)/a.output.name
    for x in (root,geo.REPO,a.audit.resolve(strict=True),a.entrance_graph.resolve(strict=True)):
        geo.stage.separate(x,out)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    geo.stage.run_git(geo.REPO,"merge-base","--is-ancestor",AUDIT_HEAD,head)
    if geo.stage.file_hash(a.audit)!=AUDIT_SHA or a.audit.stat().st_size!=82223:
        raise ValueError("fixed audit mismatch")
    audit=json.loads(a.audit.read_text(encoding="utf-8"))
    road=geo.evidence("road-variants")
    sp=geo.REPO/"data/keihan-3way/stations.json"
    if (audit["head"]!=AUDIT_HEAD or audit["missionEligible"] is not False or audit["stationCount"]!=59
        or audit["stationSha256"]!=road["stationSha256"] or audit["stagingSha256"]!=road["stagingSha256"]
        or geo.stage.file_hash(sp)!=road["stationSha256"]):
        raise ValueError("fixed evidence chain mismatch")
    stations=json.loads(sp.read_text(encoding="utf-8"))
    if len(stations)!=59:
        raise ValueError("fixed station count mismatch")
    with ExitStack() as stack:
        def db(path,sha):
            return stack.enter_context(geo.read_db(path,sha))
        src=db(geo.locate(root,"staging.sqlite",road["stagingSha256"]),road["stagingSha256"])
        b3=road["variants"]["B3"]["sqliteSha256"]
        graphs={"B3":db(geo.locate(root,"B3.sqlite",b3),b3),"B3E":db(a.entrance_graph.resolve(strict=True),E_SHA)}
        rows=inspect(src,graphs,stations,audit["stations"])
    hints=[h for row in rows for h in row["hints"]]
    if len(hints)!=66 or len({h["entranceNodeId"] for h in hints})!=46:
        raise ValueError("fixed hint counts differ")
    if geo.stage.file_hash(a.audit)!=AUDIT_SHA or geo.stage.file_hash(sp)!=road["stationSha256"] or geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("input changed")
    report=dict(schema="phase5-station-operator-evidence-v1",head=head,auditSha256=AUDIT_SHA,
        stagingSha256=road["stagingSha256"],stationSha256=road["stationSha256"],graphSha256={"B3":b3,"B3E":E_SHA},
        stationCount=len(rows),hintCount=len(hints),identityCounts=dict(Counter(h["identityStatus"] for h in hints)),
        ownershipCounts=dict(Counter(h["ownershipStatus"] for h in hints)),
        graphMembershipCounts={v:sum(h["graphVertexPresent"][v] for h in hints) for v in ("B3","B3E")},
        stations=rows,researchConnectedCount=0,missionEligible=False,status="diagnostics-only",
        license="ODbL-1.0",attribution=geo.ATTRIBUTION,
        limitations=["exact normalized names and explicit operator aliases are only hints; shared operators not resolved",
                     "blank role is not entrance ownership; exact graph membership is not station traversal",
                     "no connection promotion, real-world permission or mission eligibility"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps({k:v for k,v in report.items() if k!="stations"},ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
