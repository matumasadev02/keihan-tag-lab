"""Offline direct-target attributes and combined response coverage, not semantic validation."""
from collections import Counter
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import shutil
import sys
import time

def load(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+".py"))
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

attrs=load("wikidata-attributes")
fetch=load("wikidata-target-fetch")
stage=attrs.stage
pilot=attrs.pilot
catalogue=fetch.catalogue
PRESENT="response-present-unverified"
STATES={PRESENT,"identity-mismatch","missing","unresolved"}


def coverage(initial,additional):
    rows={"initial":initial,"additional":additional}
    states={}
    for group in rows.values():
        for row in group:
            q=row["qid"]
            if not pilot.QID.fullmatch(q) or q in states or row["status"] not in STATES or row["missionEligible"] is not False:
                raise ValueError("invalid or duplicate entity identity")
            states[q]=row["status"]
    result={}
    for name,group in rows.items():
        counts={p:Counter() for p in attrs.PROPERTIES}
        missing={p:set() for p in attrs.PROPERTIES}
        for row in group:
            if row["status"]!=PRESENT:
                if "properties" in row:
                    raise ValueError("attributes on exceptional response")
                continue
            if set(row["properties"])!=set(attrs.PROPERTIES):
                raise ValueError("unexpected properties")
            for p,claims in row["properties"].items():
                for c in claims:
                    q=c["targetQid"]
                    if q is None:
                        continue
                    if not pilot.QID.fullmatch(q) or c["status"]!="direct-item-unverified" or c["property"]!=p:
                        raise ValueError("invalid direct reference")
                    state=states.get(q,"not-requested")
                    counts[p][state]+=1
                    if state!=PRESENT and c["rank"] in ("normal","preferred"):
                        missing[p].add(q)
        result[name]={"occurrencesByProperty":{p:dict(v) for p,v in counts.items()},
                      "unresolvedNondeprecatedDistinctByProperty":{p:len(v) for p,v in missing.items()},
                      "unresolvedNondeprecatedDistinctOverall":len(set().union(*missing.values()))}
    return {"combinedEntityStatusCounts":dict(Counter(states.values())),"combinedTargetCoverage":result}


def main():
    if len(sys.argv)!=5:
        raise SystemExit("usage: python3 -B wikidata-target-attributes.py ABS_ATTR_DIR ABS_PLAN_DIR ABS_FETCH_DIR NEW_ABS_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b,c,d=map(Path,sys.argv[1:])
    if not all(x.is_absolute() for x in (a,b,c,d)):
        raise ValueError("absolute paths required")
    initial,plan,src=(x.resolve(strict=True) for x in (a,b,c))
    out=d.parent.resolve(strict=True)/d.name
    paths=(repo,initial,plan,src,out)
    for i,x in enumerate(paths):
        for y in paths[i+1:]:
            stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("new output directory and 1 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    base=repo/"experiments/phase5-geodata"
    ae=catalogue.read_json(base/"attribute-evidence-2026-12-11.json")
    pe=catalogue.read_json(base/"target-plan-evidence-2026-12-11.json")
    e=catalogue.read_json(base/"target-fetch-evidence-2026-12-11.json")
    stage.run_git(repo,"merge-base","--is-ancestor",e["head"],head)
    jp=stage.read_regular(initial,"attribute-candidates.jsonl")
    ap=stage.read_regular(initial,"attribute-report.json")
    mp=stage.read_regular(src,"manifest.json")
    rp=stage.read_regular(src,e["reportFile"])
    def verify():
        if jp.stat().st_size!=ae["outputBytes"] or stage.file_hash(jp)!=ae["outputSha256"] or stage.file_hash(ap)!=pe["attributeReportSha256"]:
            raise ValueError("fixed initial attribute mismatch")
        if any(catalogue.read_json(ap).get(k)!=v for k,v in ae.items() if k!="evidenceBasis"):
            raise ValueError("initial report mismatch")
        batches,plan_sha=fetch.read_plan(plan,pe)
        if plan_sha!=e["planReportSha256"] or pe["planSha256"]!=e["planSha256"]:
            raise ValueError("fixed plan mismatch")
        expected=dict(schema="phase5-wikidata-direct-target-manifest-v1",
            planSha256=e["planSha256"],planReportSha256=plan_sha,attributeSha256=ae["outputSha256"],
            sourceManifestSha256=pe["manifestSha256"],batches=batches,endpoint=pilot.ENDPOINT,
            license="CC0-1.0",missionEligible=False)
        if stage.file_hash(mp)!=e["manifestSha256"] or catalogue.read_json(mp)!=expected:
            raise ValueError("manifest mismatch")
        report=catalogue.read_json(rp)
        if any(report.get(k)!=v for k,v in e.items() if k not in ("reportFile","evidenceBasis")):
            raise ValueError("fixed target report mismatch")
        return batches,stage.file_hash(rp)
    lockpath=stage.read_regular(src,".lock")
    fd=os.open(lockpath,os.O_RDONLY|os.O_NOFOLLOW)
    with os.fdopen(fd,"r") as lock:
        fcntl.flock(lock,fcntl.LOCK_SH|fcntl.LOCK_NB)
        batches,report_sha=verify()
        completed=catalogue.load_checkpoints(src,batches)
        summary=catalogue.summarize(completed,batches)
        summary["status"]="target-responses-complete" if len(completed)==len(batches) else "partial"
        if any(e[k]!=v for k,v in summary.items()):
            raise ValueError("checkpoint totals mismatch")
        out.mkdir(mode=0o700)
        output=out/"target-attribute-candidates.jsonl"
        with output.open("x",encoding="utf-8") as stream:
            result=attrs.write_rows(src,batches,completed,stream)
        if result["entityStatusCounts"]!=e["entityStatusCounts"]:
            raise ValueError("attribute extraction status mismatch")
        with jp.open(encoding="utf-8") as f:
            old=[json.loads(line) for line in f]
        with output.open(encoding="utf-8") as f:
            new=[json.loads(line) for line in f]
        if {row["qid"] for row in new}!={q for batch in batches for q in batch}:
            raise ValueError("additional entity identity mismatch")
        combined=coverage(old,new)
        expected=Counter(ae["entityStatusCounts"])+Counter(e["entityStatusCounts"])
        if combined["combinedEntityStatusCounts"]!=dict(expected):
            raise ValueError("combined entity count mismatch")
        if catalogue.load_checkpoints(src,batches)!=completed or verify()!=(batches,report_sha):
            raise ValueError("source changed")
        report=dict(schema="phase5-wikidata-target-attributes-v1",head=head,
            manifestSha256=e["manifestSha256"],targetFetchReportSha256=report_sha,
            initialAttributeSha256=ae["outputSha256"],planSha256=e["planSha256"],
            license="CC0-1.0",properties=list(attrs.PROPERTIES),languages=list(attrs.LANGUAGES),
            status="direct-target-attributes-unverified",missionEligible=False,
            **result,**combined,outputSha256=stage.file_hash(output),outputBytes=output.stat().st_size,
            elapsedSeconds=round(time.monotonic()-start,3),
            limitations=["targetResponsePresent and directTargetOccurrences describe additional batch scope only",
                         "combinedTargetCoverage includes original and additional entity response states, not semantic validity",
                         "no recursive expansion, hierarchy closure, OSM matching or mission eligibility"])
        pilot.write_json(out/"target-attribute-report.json",report)
        print(json.dumps(report,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
