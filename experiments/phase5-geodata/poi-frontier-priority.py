"""Compare bounded Wikidata frontier priorities for all and POI-linked roots."""
from collections import Counter, defaultdict
from contextlib import closing
import importlib.util
import json
from pathlib import Path
import shutil
import sqlite3
import sys
import time

spec=importlib.util.spec_from_file_location("hierarchy",Path(__file__).with_name("wikidata-hierarchy.py"))
hierarchy=importlib.util.module_from_spec(spec)
spec.loader.exec_module(hierarchy)
stage=hierarchy.stage
BUDGETS=(50,100,200,400,634)


def prioritise(initial,additional,poi_qids,expected_frontier):
    hierarchy.target.coverage(initial,additional)
    states,adj,_,_=hierarchy.make_graph(initial+additional)
    all_roots={r["qid"] for r in initial}
    if not poi_qids<=all_roots:
        raise ValueError("POI root missing from initial attributes")
    entries={}
    by_root={}
    searched=set()
    for q in sorted(all_roots):
        if states[q]!=hierarchy.PRESENT or not adj["P31"].get(q):
            continue
        searched.add(q)
        _,pending,cut,exhausted=hierarchy.reach(q,adj,states)
        if cut or exhausted:
            raise ValueError("unexpected exploration bound")
        by_root[q]=set(pending)
        for v,(d,status) in pending.items():
            if status!="not-requested":
                raise ValueError("unexpected frontier state")
            item=entries.setdefault(v,dict(qid=v,status=status,rootCount=0,minP279Depth=d,
                                          poiRootCount=0,poiMinP279Depth=None))
            item["rootCount"]+=1
            item["minP279Depth"]=min(item["minP279Depth"],d)
            if q in poi_qids:
                item["poiRootCount"]+=1
                old=item["poiMinP279Depth"]
                item["poiMinP279Depth"]=d if old is None else min(old,d)
    baseline=sorted(({k:x[k] for k in ("qid","status","rootCount","minP279Depth")} for x in entries.values()),
                    key=lambda x:(-x["rootCount"],x["minP279Depth"],x["qid"]))
    if baseline!=expected_frontier:
        raise ValueError("reconstructed frontier differs")
    ranked=sorted(entries.values(),key=lambda x:(-x["poiRootCount"],x["poiMinP279Depth"] if x["poiMinP279Depth"] is not None else 999,
                                                   -x["rootCount"],x["minP279Depth"],x["qid"]))
    by_all=[entries[x["qid"]] for x in baseline]
    roots=poi_qids & searched
    unresolved={q:by_root[q] for q in roots if by_root[q]}
    def compare(order):
        result=[]
        for n in BUDGETS:
            selected={x["qid"] for x in order[:n]}
            result.append(dict(budget=n,selected=len(selected),
                poiRootsWithAnyCurrentFrontierSelected=sum(bool(v & selected) for v in unresolved.values()),
                poiRootsWithAllCurrentFrontierSelected=sum(v<=selected for v in unresolved.values()),
                poiRootFrontierPairsSelected=sum(len(v & selected) for v in unresolved.values())))
        return result
    return ranked,dict(initialRoots=len(all_roots),poiTaggedRoots=len(poi_qids),searchedPoiRoots=len(roots),
        poiRootsWithUnresolvedFrontier=len(unresolved),poiReachableFrontierQids=sum(x["poiRootCount"]>0 for x in ranked),
        distinctFrontierQids=len(ranked),poiRootFrontierPairs=sum(map(len,unresolved.values())),
        budgetComparisons={"allRoots":compare(by_all),"poiRoots":compare(ranked)})


def main():
    if len(sys.argv)!=6:
        raise SystemExit("usage: python3 -B poi-frontier-priority.py ABS_INITIAL_DIR ABS_ADDITIONAL_DIR ABS_GRAPH_DIR ABS_LINK_DIR NEW_ABS_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    paths=list(map(Path,sys.argv[1:]))
    if not all(p.is_absolute() for p in paths):
        raise ValueError("absolute paths required")
    a,b,c,d=(p.resolve(strict=True) for p in paths[:4])
    out=paths[4].parent.resolve(strict=True)/paths[4].name
    dirs=(repo,a,b,c,d,out)
    for i,x in enumerate(dirs):
        for y in dirs[i+1:]:
            stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("new output directory and 1 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    base=repo/"experiments/phase5-geodata"
    def ev(name):
        return json.loads((base/name).read_text(encoding="utf-8"))
    e=ev("hierarchy-evidence-2026-12-11.json")
    ie=ev("identity-indexed-evidence-2026-12-11.json")
    ce=ev("identity-comparison-evidence-2026-12-11.json")
    if ie["attributeSha256"]!=e["initialAttributeSha256"] or ce["candidateSha256"]!=ie["sqliteSha256"] or ce["status"]!="logical-rows-identical":
        raise ValueError("evidence chain mismatch")
    for item in (e,ie):
        stage.run_git(repo,"merge-base","--is-ancestor",item["head"],head)
    ap=stage.read_regular(a,"attribute-candidates.jsonl")
    bp=stage.read_regular(b,"target-attribute-candidates.jsonl")
    cp=stage.read_regular(c,"frontier.jsonl")
    cr=stage.read_regular(c,"hierarchy-report.json")
    dp=stage.read_regular(d,"poi-identity-links.sqlite")
    dr=stage.read_regular(d,"identity-link-report.json")
    def verify():
        for p,h in ((ap,e["initialAttributeSha256"]),(bp,e["additionalAttributeSha256"]),
                    (cp,e["files"]["frontier.jsonl"]["sha256"]),(cr,e["reportSha256"]),
                    (dp,ie["sqliteSha256"]),(dr,ce["candidateReportSha256"])):
            if stage.file_hash(p)!=h:
                raise ValueError("fixed input mismatch")
        for suffix in ("-wal","-shm","-journal"):
            side=Path(str(dp)+suffix)
            if side.exists() or side.is_symlink():
                raise ValueError("input sidecar")
    verify()
    def rows(p):
        with p.open(encoding="utf-8") as f:
            return [json.loads(line) for line in f]
    frontier=rows(cp)
    if len(frontier)!=e["distinctFrontierQids"] or any(x["missionEligible"] is not False for x in frontier):
        raise ValueError("frontier mismatch")
    frontier=[{k:v for k,v in x.items() if k!="missionEligible"} for x in frontier]
    with closing(sqlite3.connect(dp.as_uri()+"?mode=ro",uri=True)) as db:
        db.execute("PRAGMA query_only=ON")
        poi={q for q, in db.execute("SELECT qid FROM qid_group WHERE poi_count>0")}
    ranked,result=prioritise(rows(ap),rows(bp),poi,frontier)
    if result["initialRoots"]!=5426 or result["distinctFrontierQids"]!=634:
        raise ValueError("fixed totals mismatch")
    verify()
    out.mkdir(mode=0o700)
    output=out/"poi-frontier-priority.jsonl"
    with output.open("x",encoding="utf-8") as f:
        for row in ranked:
            f.write(stage.compact({**row,"missionEligible":False})+"\n")
    report=dict(schema="phase5-poi-frontier-priority-v1",head=head,
        hierarchyReportSha256=e["reportSha256"],identitySha256=ie["sqliteSha256"],
        license="ODbL-1.0",attributeSourceLicense="CC0-1.0",
        attribution=ie["attribution"],status="diagnostics-only",missionEligible=False,
        **result,outputSha256=stage.file_hash(output),outputBytes=output.stat().st_size,
        elapsedSeconds=round(time.monotonic()-start,3),
        limitations=["POI roots are distinct tagged QIDs, not verified physical locations; includes outside boundary",
                     "budget comparison covers current known frontier only, not new ancestors or semantic usefulness",
                     "ranking is not approval to fetch; no network or mission eligibility"])
    with (out/"priority-report.json").open("x",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(report,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
