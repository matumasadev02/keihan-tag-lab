"""Offline plan for distinct direct Wikidata reference targets.

Never fetch, follow redirects, expand hierarchies, or infer claim validity.
"""
from collections import Counter, defaultdict
import importlib.util
import json
from pathlib import Path
import shutil
import sys
import time

spec=importlib.util.spec_from_file_location("attrs",Path(__file__).with_name("wikidata-attributes.py"))
attrs=importlib.util.module_from_spec(spec)
spec.loader.exec_module(attrs)
stage=attrs.stage
pilot=attrs.pilot
PROPERTIES=attrs.PROPERTIES
PRESENT="response-present-unverified"
VALID_STATES={PRESENT,"identity-mismatch","missing","unresolved"}
RANKS={"preferred","normal","deprecated"}


def qid_key(q):
    if not isinstance(q,str) or not pilot.QID.fullmatch(q):
        raise ValueError("invalid QID")
    return len(q),q


def plan(rows):
    states={}
    occurrences=defaultdict(list)
    property_counts={p:Counter() for p in PROPERTIES}
    coverage={p:Counter() for p in PROPERTIES}
    flags=[]
    for row in rows:
        qid=row["qid"]
        qid_key(qid)
        state=row["status"]
        if qid in states or state not in VALID_STATES or row["missionEligible"] is not False:
            raise ValueError("duplicate or unexpected entity record")
        states[qid]=state
        if state!=PRESENT:
            if "properties" in row:
                raise ValueError("exception must not contain attributes")
            continue
        props=row["properties"]
        if set(props)!=set(PROPERTIES):
            raise ValueError("unexpected property set")
        for prop in PROPERTIES:
            claims=props[prop]
            coverage[prop]["entities-with-statements" if claims else "entities-without-statements"]+=1
            for claim in claims:
                if claim["property"]!=prop:
                    raise ValueError("claim property mismatch")
                status=claim["status"]
                property_counts[prop][status]+=1
                target=claim["targetQid"]
                if target is None:
                    if status=="direct-item-unverified":
                        raise ValueError("direct item without QID")
                    continue
                qid_key(target)
                if status!="direct-item-unverified" or claim["rank"] not in RANKS or type(claim["targetResponsePresent"]) is not bool:
                    raise ValueError("unexpected target record")
                flags.append((target,claim["targetResponsePresent"]))
                occurrences[target].append(dict(sourceQid=qid,property=prop,rank=claim["rank"]))
    counts=Counter()
    for target,flag in flags:
        actual=states.get(target)==PRESENT
        if flag!=actual:
            raise ValueError("target coverage mismatch")
        counts["present" if actual else "not-present"]+=1
    targets=[]
    categories=Counter()
    for target in sorted(occurrences,key=qid_key):
        refs=occurrences[target]
        state=states.get(target,"not-requested")
        nondeprecated=any(x["rank"]!="deprecated" for x in refs)
        if state==PRESENT:
            action="reuse-existing"
        elif state!="not-requested":
            action="known-exception-hold"
        elif not nondeprecated:
            action="deprecated-only-hold"
        else:
            action="new-request-candidate"
        categories[action]+=1
        targets.append(dict(qid=target,priorStatus=state,action=action,
            occurrences=len(refs),properties=dict(Counter(x["property"] for x in refs)),
            ranks=dict(Counter(x["rank"] for x in refs)),
            distinctSourceQids=len({x["sourceQid"] for x in refs}),references=refs))
    new_qids=[x["qid"] for x in targets if x["action"]=="new-request-candidate"]
    batches=[new_qids[i:i+50] for i in range(0,len(new_qids),50)]
    return dict(entityStatusCounts=dict(Counter(states.values())),
        propertyStatementCounts={p:dict(v) for p,v in property_counts.items()},
        propertyEntityCoverage={p:dict(v) for p,v in coverage.items()},
        directTargetOccurrences=dict(counts),distinctTargets=len(targets),
        targetActionCounts=dict(categories),targets=targets,newRequestBatches=batches)


def main():
    if len(sys.argv)!=3:
        raise SystemExit("usage: python3 -B wikidata-target-plan.py ABSOLUTE_ATTR_DIR NEW_ABSOLUTE_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b=map(Path,sys.argv[1:])
    if not a.is_absolute() or not b.is_absolute():
        raise ValueError("absolute paths required")
    src=a.resolve(strict=True)
    out=b.parent.resolve(strict=True)/b.name
    for x,y in ((repo,src),(repo,out),(src,out)):
        stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("new output directory and 1 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    e=json.loads((repo/"experiments/phase5-geodata/attribute-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    rp=stage.read_regular(src,"attribute-report.json")
    jp=stage.read_regular(src,"attribute-candidates.jsonl")
    def verify():
        if jp.stat().st_size!=e["outputBytes"] or stage.file_hash(jp)!=e["outputSha256"]:
            raise ValueError("fixed attribute output mismatch")
        report=json.loads(rp.read_text(encoding="utf-8"))
        if any(report.get(k)!=v for k,v in e.items() if k!="evidenceBasis"):
            raise ValueError("attribute report differs from recorded evidence")
        return stage.file_hash(rp)
    report_sha=verify()
    stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    with jp.open(encoding="utf-8") as f:
        result=plan(json.loads(line) for line in f)
    for key in ("entityStatusCounts","propertyStatementCounts","propertyEntityCoverage","directTargetOccurrences"):
        if result[key]!=e[key]:
            raise ValueError("recomputed classification differs: "+key)
    if verify()!=report_sha:
        raise ValueError("input changed")
    target_rows=result.pop("targets")
    batches=result.pop("newRequestBatches")
    out.mkdir(mode=0o700)
    pp=out/"target-plan.json"
    meta=dict(schema="phase5-wikidata-target-plan-v1",head=head,
        attributeSha256=e["outputSha256"],attributeReportSha256=report_sha,
        manifestSha256=e["manifestSha256"],license="CC0-1.0",
        status="plan-only",missionEligible=False)
    pilot.write_json(pp,{**meta,"targets":target_rows,"newRequestBatches":batches})
    report={**meta,**result,"newRequestQids":sum(map(len,batches)),"newRequestBatches":len(batches),
        "planSha256":stage.file_hash(pp),"planBytes":pp.stat().st_size,
        "elapsedSeconds":round(time.monotonic()-start,3),
        "limitations":["rank and occurrence metadata are not truth or applicability checks",
                       "new requests are candidates only; no network or automatic redirect resolution",
                       "no recursive expansion, OSM matching, or mission eligibility"]}
    pilot.write_json(out/"target-plan-report.json",report)
    print(json.dumps(report,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
