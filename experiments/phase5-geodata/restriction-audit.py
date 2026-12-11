"""Audit five incomplete restrictions against the pinned Kansai snapshot.

No data is merged into the staging DB. No walking permissions or routes are inferred.
"""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

spec = importlib.util.spec_from_file_location("stage_osm", Path(__file__).with_name("stage-osm.py"))
stage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage)


def audit(lines, expected):
    objects = {}
    for line in lines:
        kind, oid, tags, body = stage.parse_opl(line)
        key = (kind, oid)
        if key in objects:
            raise ValueError("duplicate object in extracted subset")
        objects[key] = (tags, body)
        if len(objects) > 100000:
            raise ValueError("unexpectedly large restriction subset")
    rows = []
    for e in expected:
        oid = e["id"]
        root = objects.get(("r", oid))
        if root is None:
            rows.append(dict(id=oid,status="root-not-found-in-subset",walkingApplicability="unverified"))
            continue
        tags, members = root
        expected_members = [(x["kind"],x["id"],x["role"]) for x in e["missing"]]
        gaps = [dict(kind=k,id=i,role=role) for k,i,role in members if (k,i) not in objects]
        resolved = []
        for kind,i,role in expected_members:
            present = (kind,i) in objects
            missing_nodes = []
            if present and kind == "w":
                missing_nodes = sorted(set(n for n in objects[(kind,i)][1] if ("n",n) not in objects))
            resolved.append(dict(kind=kind,id=i,role=role,present=present,
                membershipMatches=(kind,i,role) in members,missingWayNodes=missing_nodes))
        rows.append(dict(id=oid,status="root-present-unverified",
            tags={k:v for k,v in tags.items() if k in ("type","restriction","except") or k.startswith("restriction:")},
            restrictionMatches=tags.get("type")=="restriction" and tags.get("restriction")==e["restriction"],
            expectedMissingMembers=resolved,directMissing=gaps,walkingApplicability="unverified"))
    return dict(objectCounts={k:sum(key[0]==k for key in objects) for k in ("n","w","r")},
                missingWayNodeOccurrences=sum(sum(("n",n) not in objects for n in body)
                    for (kind,_),(_,body) in objects.items() if kind=="w"),
                rows=rows)


def main():
    if len(sys.argv)!=3:
        raise SystemExit("usage: python3 -B restriction-audit.py ABSOLUTE_RAW_DIR NEW_ABSOLUTE_OUTPUT_DIR")
    start=time.monotonic()
    repo=Path(__file__).resolve().parents[2]
    a,b=map(Path,sys.argv[1:])
    if not a.is_absolute() or not b.is_absolute():
        raise ValueError("absolute paths required")
    src=a.resolve(strict=True)
    out=b.parent.resolve(strict=True)/b.name
    for x,y in [(repo,src),(repo,out),(src,out)]:
        stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free<1024**3:
        raise ValueError("new directory and 1 GiB free required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    evidence=json.loads((repo/"experiments/phase5-geodata/node-search-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    acquisition=json.loads((repo/"experiments/phase5-geodata/acquisition-evidence-2026-12-11.json").read_text(encoding="utf-8"))["source"]
    if evidence["sourceSha256"]!=acquisition["sha256"]:
        raise ValueError("source records differ")
    pbf=stage.read_regular(src,acquisition["sourceFile"])
    if pbf.stat().st_size!=acquisition["bytes"] or stage.file_hash(pbf)!=acquisition["sha256"]:
        raise ValueError("fixed source differs")
    expected=evidence["incompleteRestrictions"]
    ids=[e["id"] for e in expected]
    if len(ids)!=5 or len(set(ids))!=5 or any(type(i) is not int or i<=0 for i in ids):
        raise ValueError("expected five distinct relation IDs")
    out.mkdir(mode=0o700)
    subset=out/"restriction-subset.osm.pbf"
    env={**os.environ,"LC_ALL":"C"}
    print("[1/3] Extract five restriction roots and references",file=sys.stderr,flush=True)
    with (out/"getid.log").open("xb") as log:
        p=subprocess.run(["osmium","getid","--add-referenced","--no-progress","--output",str(subset),
                          str(pbf),*["r"+str(i) for i in ids]],stderr=log,env=env)
    if p.returncode not in (0,1) or not subset.is_file():
        raise RuntimeError("getid failed; inspect local log")
    print("[2/3] Audit extracted references",file=sys.stderr,flush=True)
    with subprocess.Popen(["osmium","cat","--output-format=opl","--no-progress",str(subset)],
                          stdout=subprocess.PIPE,text=True,encoding="utf-8",env=env) as child:
        try:
            result=audit(child.stdout,expected)
        except BaseException:
            child.terminate()
            raise
        if child.wait()!=0:
            raise RuntimeError("subset parsing failed")
    print("[3/3] Recheck original and save diagnostics",file=sys.stderr,flush=True)
    if stage.file_hash(pbf)!=acquisition["sha256"]:
        raise ValueError("source changed")
    report=dict(schema="phase5-geodata-restriction-audit-v1",head=head,sourceSha256=acquisition["sha256"],
        subsetSha256=stage.file_hash(subset),subsetBytes=subset.stat().st_size,
        getidExitCode=p.returncode,osmiumVersion=subprocess.check_output(["osmium","--version"],text=True,env=env).splitlines()[0],
        status="diagnostics-only",missionEligible=False,**result,elapsedSeconds=round(time.monotonic()-start,3),
        limitations=["getid exit 1 may indicate missing IDs or processing failure; do not infer absence from it",
                     "subset is not merged; recursive completeness and geometry not established",
                     "walking applicability and access unverified"])
    with (out/"restriction-report.json").open("x",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
        f.write("\n")
    print(json.dumps(report,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
