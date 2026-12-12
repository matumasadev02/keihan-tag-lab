"""Derive reproducible direct-target probes from fixed, actually linked POI claims."""
import argparse
from collections import Counter
from contextlib import ExitStack
import hashlib
import importlib.util
import json
from pathlib import Path

BASE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("semantic",BASE/"geodata-semantic-query.py")
semantic=importlib.util.module_from_spec(spec)
spec.loader.exec_module(semantic)
geo=semantic.geo
PROPS={"P180":"depictsQid","P547":"commemoratesQid"}


def select(candidates,attrs,states):
    counts={p:Counter() for p in PROPS}
    seen=set()
    for kind,oid,tags,_ in candidates:
        if kind not in semantic.TYPES or type(oid) is not int or oid<=0 or (kind,oid) in seen:
            raise ValueError("invalid typed identity")
        seen.add((kind,oid))
        q=tags.get("wikidata")
        if states.get(q)!=geo.PRESENT:
            continue
        for p in PROPS:
            for target in {c["targetQid"] for c in geo.claims(attrs[q],p)}:
                counts[p][target]+=1
    return {p:(min(c,key=lambda q:(-c[q],q)),c) if c else (None,c) for p,c in counts.items()}


def probe(factory,attrs,states,adj,sid):
    selected=select(factory(),attrs,states)
    results=[]
    for p,f in PROPS.items():
        q,counts=selected[p]
        if q is None:
            results.append(dict(property=p,status="no-linked-direct-target",distinctTargets=0,missionEligible=False))
            continue
        request=dict(queryId="fixed-direct-"+p,snapshotId=sid,scope="all",limit=20,filters={f:q})
        result=semantic.search(factory(),attrs,states,adj,request)
        if result["totalMatches"]!=counts[q] or any(
            not any(h.get("property")==p and h.get("targetQid")==q for h in row["matchedBy"])
            for row in result["results"]):
            raise ValueError("direct target probe mismatch")
        results.append(dict(property=p,status="matched-research-probe",targetQid=q,
            targetLabel=geo.label(q,attrs),targetResponseStatus=states.get(q,"not-requested"),
            distinctTargets=len(counts),expectedMatches=counts[q],queryResult=result,missionEligible=False))
    return results


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    p.add_argument("output",type=Path)
    a=p.parse_args()
    if not a.root.is_absolute() or not a.output.is_absolute():
        raise ValueError("absolute paths required")
    root=a.root.resolve(strict=True)
    out=a.output.parent.resolve(strict=True)/a.output.name
    for x in (root,geo.REPO):
        geo.stage.separate(x,out)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    fixed=semantic.snapshot()
    sid=hashlib.sha256(json.dumps(fixed,sort_keys=True,separators=(",",":")).encode()).hexdigest()
    attrs,states,adj=geo.attributes(root)
    with ExitStack() as stack:
        points=stack.enter_context(geo.read_db(geo.locate(root,"node-search.sqlite",fixed["points"]),fixed["points"]))
        areas=stack.enter_context(geo.read_db(geo.locate(root,"poi-area.sqlite",fixed["areas"]),fixed["areas"]))
        results=probe(lambda:geo.all_candidates(points,areas),attrs,states,adj,sid)
    for name,key in (("attribute-candidates.jsonl","initialAttributes"),("target-attribute-candidates.jsonl","additionalAttributes")):
        geo.locate(root,name,fixed[key])
    if geo.stage.run_git(geo.REPO,"rev-parse","HEAD")!=head or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("checkout changed")
    report=dict(schema="phase5-direct-target-positive-probes-v1",head=head,snapshotId=sid,inputSha256=fixed,
        selectionRule="largest distinct typed POI count per direct property, QID lexical tie-break",
        status="diagnostics-only",probes=results,missionEligible=False,
        limitations=["selection is diagnostic and data-derived, not held-out evaluation",
                     "direct nondeprecated claims only; no truth, identity, access or mission eligibility",
                     "a missing property probe is not a positive result"])
    with out.open("x",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(dict(status=report["status"],probes=[dict(property=r["property"],status=r["status"],targetQid=r.get("targetQid"),expectedMatches=r.get("expectedMatches")) for r in results],missionEligible=False)))

if __name__=="__main__":
    main()
