"""Offline extraction of direct Wikidata attribute candidates from a fixed catalogue.

No extra network requests, hierarchy closure, redirection, or POI eligibility.
"""
from collections import Counter
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import shutil
import sys
import time

spec=importlib.util.spec_from_file_location("catalogue",Path(__file__).with_name("wikidata-catalogue.py"))
catalogue=importlib.util.module_from_spec(spec)
spec.loader.exec_module(catalogue)
stage=catalogue.stage
pilot=catalogue.pilot
PROPERTIES=("P31","P279","P180","P547")
LANGUAGES=("ja","en")


def language_values(entity):
    labels,aliases,descriptions={},{},{}
    for lang in LANGUAGES:
        for field,target in (("labels",labels),("descriptions",descriptions)):
            value=entity.get(field,{}).get(lang)
            if isinstance(value,dict) and value.get("language")==lang and isinstance(value.get("value"),str):
                target[lang]=value["value"]
        values=entity.get("aliases",{}).get(lang,[])
        aliases[lang]=[v["value"] for v in values if isinstance(v,dict)
                       and v.get("language")==lang and isinstance(v.get("value"),str)]
    return dict(labels=labels,descriptions=descriptions,aliases=aliases)


def claim_candidate(prop,claim):
    snak=claim.get("mainsnak",{})
    rank=claim.get("rank")
    snaktype=snak.get("snaktype")
    obj=snak.get("datavalue",{})
    value=obj.get("value")
    target=None
    status="unsupported-or-malformed"
    if snak.get("property")==prop and rank in ("preferred","normal","deprecated"):
        if snaktype in ("somevalue","novalue"):
            status=snaktype
        elif (snaktype=="value" and snak.get("datatype")=="wikibase-item"
              and obj.get("type")=="wikibase-entityid" and isinstance(value,dict)
              and value.get("entity-type")=="item" and isinstance(value.get("id"),str)
              and pilot.QID.fullmatch(value["id"])):
            qid=value["id"]
            if "numeric-id" not in value or (type(value["numeric-id"]) is int
                and str(value["numeric-id"])==qid[1:]):
                target=qid
                status="direct-item-unverified"
    return dict(property=prop,statementId=claim.get("id"),rank=rank,snaktype=snaktype,
        targetQid=target,status=status,hasQualifiers=bool(claim.get("qualifiers")),
        referenceCount=len(claim.get("references",[])))


def extract_entity(record,entity,batch,receipt):
    row=dict(qid=record["qid"],status=record["status"],revision=record["revision"],
        batch=batch,rawSha256=receipt["sha256"],retrievedAt=receipt["retrievedAt"],missionEligible=False)
    if record["status"]!="response-present-unverified":
        row["returnedId"]=entity.get("id") if isinstance(entity,dict) else None
        return row
    row.update(language_values(entity))
    claims=entity.get("claims",{})
    row["properties"]={p:[claim_candidate(p,c) for c in claims.get(p,[])] for p in PROPERTIES}
    return row


def write_rows(src,batches,completed,stream):
    status_counts=Counter()
    property_counts={p:Counter() for p in PROPERTIES}
    coverage={p:Counter() for p in PROPERTIES}
    target_coverage=Counter()
    present={row["qid"] for receipt in completed.values() for row in receipt["entities"]
             if row["status"]=="response-present-unverified"}
    for i,qids in enumerate(batches,1):
        receipt=completed[i]
        folder=src/f"batch-{i:03}"
        raw_path=stage.read_regular(folder,receipt["file"])
        if raw_path.stat().st_size>pilot.MAX_BYTES:
            raise ValueError("response too large")
        raw=raw_path.read_bytes()
        catalogue.verify_batch(raw,receipt,i,qids)
        entities=json.loads(raw)["entities"]
        for record in receipt["entities"]:
            row=extract_entity(record,entities.get(record["qid"]),i,receipt)
            status_counts[row["status"]]+=1
            for p,claims in row.get("properties",{}).items():
                coverage[p]["entities-with-statements" if claims else "entities-without-statements"]+=1
                for claim in claims:
                    property_counts[p][claim["status"]]+=1
                    if claim["targetQid"] is not None:
                        claim["targetResponsePresent"]=claim["targetQid"] in present
                        target_coverage["present" if claim["targetResponsePresent"] else "not-present"]+=1
            stream.write(json.dumps(row,ensure_ascii=False,separators=(",",":"))+"\n")
    return dict(entityStatusCounts=dict(status_counts),
        propertyStatementCounts={p:dict(v) for p,v in property_counts.items()},
        propertyEntityCoverage={p:dict(v) for p,v in coverage.items()},
        directTargetOccurrences=dict(target_coverage))


def main():
    if len(sys.argv)!=4:
        raise SystemExit("usage: python3 -B wikidata-attributes.py ABSOLUTE_SEARCH_DIR ABSOLUTE_CATALOGUE_DIR NEW_ABSOLUTE_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b,c=map(Path,sys.argv[1:])
    if not all(p.is_absolute() for p in (a,b,c)):
        raise ValueError("absolute paths required")
    search=a.resolve(strict=True)
    src=b.resolve(strict=True)
    out=c.parent.resolve(strict=True)/c.name
    paths=(repo,search,src,out)
    for i,x in enumerate(paths):
        for y in paths[i+1:]:
            stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("new output directory and 1 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    base=repo/"experiments/phase5-geodata"
    se=catalogue.read_json(base/"node-search-evidence-2026-12-11.json")
    ev=catalogue.read_json(base/"wikidata-catalogue-evidence-2026-12-11.json")
    final=ev["reports"][-1]
    stage.run_git(repo,"merge-base","--is-ancestor",ev["head"],head)
    batches=catalogue.validate_catalogue(search,se)
    mp=stage.read_regular(src,"manifest.json")
    rp=stage.read_regular(src,final["file"])
    if stage.file_hash(mp)!=ev["manifestSha256"] or stage.file_hash(rp)!=final["sha256"]:
        raise ValueError("manifest or final report differs from recorded evidence")
    manifest=catalogue.read_json(mp)
    report=catalogue.read_json(rp)
    if (manifest["schema"]!="phase5-wikidata-catalogue-v1" or manifest["batches"]!=batches
        or manifest["searchSha256"]!=se["sqliteSha256"] or manifest["searchReportSha256"]!=se["reportSha256"]
        or manifest["endpoint"]!=pilot.ENDPOINT or manifest["license"]!="CC0-1.0"
        or manifest["missionEligible"] is not False or report["head"]!=ev["head"]
        or report["manifestSha256"]!=ev["manifestSha256"]):
        raise ValueError("fixed manifest identity mismatch")
    lockpath=stage.read_regular(src,".lock")
    fd=os.open(lockpath,os.O_RDONLY|os.O_NOFOLLOW)
    with os.fdopen(fd,"r") as lock:
        fcntl.flock(lock,fcntl.LOCK_SH|fcntl.LOCK_NB)
        completed=catalogue.load_checkpoints(src,batches)
        summary=catalogue.summarize(completed,batches)
        if summary["status"]!="catalogue-responses-complete" or any(report[k]!=v for k,v in summary.items()):
            raise ValueError("checkpoint totals differ from final report")
        out.mkdir(mode=0o700)
        rows=out/"attribute-candidates.jsonl"
        with rows.open("x",encoding="utf-8") as stream:
            result=write_rows(src,batches,completed,stream)
        if result["entityStatusCounts"]!=summary["entityStatusCounts"]:
            raise ValueError("attribute entity counts mismatch")
        if (catalogue.load_checkpoints(src,batches)!=completed or catalogue.validate_catalogue(search,se)!=batches
            or stage.file_hash(mp)!=ev["manifestSha256"] or stage.file_hash(rp)!=final["sha256"]):
            raise ValueError("source changed")
        result=dict(schema="phase5-wikidata-attributes-v1",head=head,manifestSha256=ev["manifestSha256"],
            catalogueReportSha256=final["sha256"],searchSha256=se["sqliteSha256"],
            license="CC0-1.0",properties=list(PROPERTIES),languages=list(LANGUAGES),
            status="direct-attributes-unverified",missionEligible=False,**result,
            outputSha256=stage.file_hash(rows),outputBytes=rows.stat().st_size,
            elapsedSeconds=round(time.monotonic()-start,3),
            limitations=["direct statements only; ranks preserved, no truth or temporal validity inference",
                         "qualifier presence and reference count only; consult fixed raw response for full context",
                         "no redirects or target fetching; no hierarchy closure, OSM matching or mission eligibility"])
        pilot.write_json(out/"attribute-report.json",result)
        print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
