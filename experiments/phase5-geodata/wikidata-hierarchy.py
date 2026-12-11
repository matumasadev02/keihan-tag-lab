"""Bounded classification hints, not truth, full closure, or mission eligibility."""
from collections import Counter, defaultdict, deque
import importlib.util
import json
from pathlib import Path
import shutil
import sys
import time

spec=importlib.util.spec_from_file_location("target_attrs",Path(__file__).with_name("wikidata-target-attributes.py"))
target=importlib.util.module_from_spec(spec)
spec.loader.exec_module(target)
stage=target.stage
PRESENT=target.PRESENT
DEPTH=8
MAX_VISITS=10000


def make_graph(rows):
    states={r["qid"]:r["status"] for r in rows}
    edges=[]
    adjacency={p:defaultdict(set) for p in ("P31","P279")}
    counts=Counter()
    for row in rows:
        if row["status"]!=PRESENT:
            continue
        for p in adjacency:
            for c in row["properties"][p]:
                q=c["targetQid"]
                if c["status"]!="direct-item-unverified" or q is None:
                    counts["non-item-or-unsupported"]+=1
                    continue
                if c["rank"]=="deprecated":
                    counts["deprecated"]+=1
                    continue
                if c["rank"] not in ("normal","preferred"):
                    raise ValueError("unexpected rank")
                counts["retained"]+=1
                edges.append(dict(sourceQid=row["qid"],targetQid=q,property=p,
                    rank=c["rank"],statementId=c.get("statementId"),
                    hasQualifiers=c["hasQualifiers"],targetStatus=states.get(q,"not-requested"),
                    missionEligible=False))
                adjacency[p][row["qid"]].add(q)
    return states,adjacency,edges,dict(counts)


def cycle_components(adjacency,states):
    # Iterative Kosaraju on response-present P279 vertices only.
    graph={q:sorted(v for v in adjacency.get(q,()) if states.get(v)==PRESENT)
           for q,s in states.items() if s==PRESENT}
    reverse={q:[] for q in graph}
    for q,vs in graph.items():
        for v in vs:
            reverse[v].append(q)
    seen=set()
    order=[]
    for q in sorted(graph):
        if q in seen:
            continue
        seen.add(q)
        stack=[(q,iter(graph[q]))]
        while stack:
            u,it=stack[-1]
            v=next(it,None)
            if v is None:
                order.append(u)
                stack.pop()
            elif v not in seen:
                seen.add(v)
                stack.append((v,iter(graph[v])))
    seen.clear()
    cycles=[]
    for q in reversed(order):
        if q in seen:
            continue
        component=[]
        stack=[q]
        seen.add(q)
        while stack:
            u=stack.pop()
            component.append(u)
            for v in reverse[u]:
                if v not in seen:
                    seen.add(v)
                    stack.append(v)
        if len(component)>1 or q in graph[q]:
            cycles.append(sorted(component))
    return sorted(cycles)


def reach(root,adjacency,states,depth=DEPTH,limit=MAX_VISITS):
    # A single P31 step followed exclusively by P279. Distances count P279 steps.
    queue=deque((q,0) for q in sorted(adjacency["P31"].get(root,())))
    seen={}
    pending={}
    exhausted=False
    while queue:
        q,d=queue.popleft()
        if q in seen:
            continue
        if len(seen)>=limit:
            exhausted=True
            break
        seen[q]=d
        state=states.get(q,"not-requested")
        if state!=PRESENT:
            pending[q]=(d,state)
            continue
        neighbours=adjacency["P279"].get(q,())
        if d<depth:
            queue.extend((v,d+1) for v in sorted(neighbours) if v not in seen)
    cutoff=any(d==depth and states.get(q)==PRESENT and any(v not in seen for v in adjacency["P279"].get(q,())) for q,d in seen.items())
    return seen,pending,cutoff,exhausted


def analyse(initial,additional):
    combined=target.coverage(initial,additional)
    states,adj,edges,counts=make_graph(initial+additional)
    cycles=cycle_components(adj["P279"],states)
    root_counts=Counter()
    frontier={}
    depth_counts=Counter()
    rows=[]
    for row in initial:
        q=row["qid"]
        if row["status"]!=PRESENT:
            root_counts["response-exception"]+=1
            continue
        if not adj["P31"].get(q):
            root_counts["no-retained-P31"]+=1
            continue
        root_counts["searched"]+=1
        seen,pending,cutoff,exhausted=reach(q,adj,states)
        if cutoff:
            root_counts["depth-bound-reached"]+=1
        if exhausted:
            root_counts["visit-bound-reached"]+=1
        if pending:
            root_counts["unresolved-frontier"]+=1
        for d in seen.values():
            depth_counts[d]+=1
        for v,(d,status) in pending.items():
            item=frontier.setdefault(v,dict(qid=v,status=status,rootCount=0,minP279Depth=d))
            item["rootCount"]+=1
            item["minP279Depth"]=min(item["minP279Depth"],d)
        rows.append(dict(qid=q,reachedCount=len(seen),reachedPresent=sum(states.get(v)==PRESENT for v in seen),
            unresolvedCount=len(pending),depthBoundReached=cutoff,visitBoundReached=exhausted,missionEligible=False))
    ordered=sorted(frontier.values(),key=lambda x:(-x["rootCount"],x["minP279Depth"],x["qid"]))
    report=dict(**combined,retainedStatementCounts=counts,distinctEdgesByProperty={p:sum(map(len,a.values())) for p,a in adj.items()},
        cyclicP279Components=len(cycles),cyclicP279Vertices=sum(map(len,cycles)),cycleExamples=cycles[:20],
        rootCounts=dict(root_counts),depthOccurrenceCounts={str(k):v for k,v in sorted(depth_counts.items())},
        distinctFrontierQids=len(frontier),frontierStatusCounts=dict(Counter(x["status"] for x in ordered)),
        maxP279Depth=DEPTH,maxVisitsPerRoot=MAX_VISITS)
    return edges,rows,ordered,report


def main():
    if len(sys.argv)!=4:
        raise SystemExit("usage: python3 -B wikidata-hierarchy.py ABS_INITIAL_DIR ABS_ADDITIONAL_DIR NEW_ABS_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b,c=map(Path,sys.argv[1:])
    if not all(p.is_absolute() for p in (a,b,c)):
        raise ValueError("absolute paths required")
    a,b=a.resolve(strict=True),b.resolve(strict=True)
    out=c.parent.resolve(strict=True)/c.name
    paths=(repo,a,b,out)
    for i,x in enumerate(paths):
        for y in paths[i+1:]:
            stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("new output directory and 1 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    base=repo/"experiments/phase5-geodata"
    e=target.catalogue.read_json(base/"attribute-evidence-2026-12-11.json")
    te=target.catalogue.read_json(base/"target-attribute-evidence-2026-12-11.json")
    pe=target.catalogue.read_json(base/"target-plan-evidence-2026-12-11.json")
    if te["initialAttributeSha256"]!=e["outputSha256"]:
        raise ValueError("evidence chain mismatch")
    for ev in (e,te):
        stage.run_git(repo,"merge-base","--is-ancestor",ev["head"],head)
    ap=stage.read_regular(a,"attribute-candidates.jsonl")
    ar=stage.read_regular(a,"attribute-report.json")
    bp=stage.read_regular(b,"target-attribute-candidates.jsonl")
    br=stage.read_regular(b,"target-attribute-report.json")
    def verify():
        for p,r,ev in ((ap,ar,e),(bp,br,te)):
            if p.stat().st_size!=ev["outputBytes"] or stage.file_hash(p)!=ev["outputSha256"]:
                raise ValueError("attribute hash mismatch")
            report=target.catalogue.read_json(r)
            if any(report.get(k)!=v for k,v in ev.items() if k!="evidenceBasis"):
                raise ValueError("attribute report mismatch")
        if stage.file_hash(ar)!=pe["attributeReportSha256"]:
            raise ValueError("initial report hash mismatch")
        return stage.file_hash(br)
    report_sha=verify()
    with ap.open(encoding="utf-8") as f:
        initial=[json.loads(line) for line in f]
    with bp.open(encoding="utf-8") as f:
        additional=[json.loads(line) for line in f]
    edges,rows,frontier,result=analyse(initial,additional)
    for k in ("combinedEntityStatusCounts","combinedTargetCoverage"):
        if result[k]!=te[k]:
            raise ValueError("combined coverage mismatch")
    if verify()!=report_sha:
        raise ValueError("input changed")
    out.mkdir(mode=0o700)
    files={}
    for name,data in (("classification-edges.jsonl",edges),("root-coverage.jsonl",rows),("frontier.jsonl",frontier)):
        path=out/name
        with path.open("x",encoding="utf-8") as f:
            for row in data:
                f.write(stage.compact({**row,"missionEligible":False})+"\n")
        files[name]=dict(sha256=stage.file_hash(path),bytes=path.stat().st_size,rows=len(data))
    report=dict(schema="phase5-wikidata-hierarchy-v1",head=head,initialAttributeSha256=e["outputSha256"],
        additionalAttributeSha256=te["outputSha256"],additionalReportSha256=report_sha,
        license="CC0-1.0",status="bounded-classification-hints-only",missionEligible=False,
        **result,files=files,elapsedSeconds=round(time.monotonic()-start,3),
        limitations=["roots are initial OSM-linked QIDs, not verified POIs",
                     "one P31 then bounded P279 only; P180 and P547 not classification edges",
                     "normal and preferred ranks retained, qualified claims retained as unverified hints",
                     "cycle detection limited to response-present P279 graph",
                     "frontier root counts are diagnostic priorities, not approval to fetch",
                     "no network, semantic validation, full hierarchy closure or mission eligibility"])
    target.pilot.write_json(out/"hierarchy-report.json",report)
    print(json.dumps(report,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
