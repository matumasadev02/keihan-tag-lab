"""Inventory a quiescent geodata tree and verify a separately restored copy."""
import argparse
from contextlib import ExitStack
import importlib.util
import json
from pathlib import Path
import stat
import os
import hashlib

BASE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("catalogue",BASE/"wikidata-catalogue.py")
cat=importlib.util.module_from_spec(spec)
spec.loader.exec_module(cat)
stage=cat.stage
SCHEMA="phase5-geodata-backup-inventory-v1"


def inventory(root):
    rows=[]
    def scan(d):
        for p in sorted(d.iterdir()):
            mode=p.lstat().st_mode
            if stat.S_ISDIR(mode):
                if p.name.startswith(".pending-"):
                    raise ValueError("unfinished checkpoint: "+str(p))
                scan(p)
            elif stat.S_ISREG(mode):
                if p.name.endswith(("-wal","-shm","-journal")):
                    raise ValueError("database sidecar: "+str(p))
                before=p.stat()
                sha=stage.file_hash(p)
                after=p.stat()
                if (before.st_ino,before.st_size,before.st_mtime_ns)!=(after.st_ino,after.st_size,after.st_mtime_ns):
                    raise ValueError("file changed during inventory")
                rows.append(dict(path=p.relative_to(root).as_posix(),bytes=after.st_size,sha256=sha))
            else:
                raise ValueError("nonregular entry: "+str(p))
    scan(root)
    return sorted(rows,key=lambda x:x["path"])


def fixed_inputs(root,rows):
    def ev(name):
        return cat.read_json(BASE/(name+"-evidence-2026-12-11.json"))
    def locate(name,sha):
        hits=[root/x["path"] for x in rows if Path(x["path"]).name==name and x["sha256"]==sha]
        if not hits:
            raise ValueError("missing fixed input: "+name)
        return hits[0]
    acq=ev("acquisition")["source"]
    raw=locate(acq["sourceFile"],acq["sha256"])
    boundary=locate("boundary.geojson",acq["boundarySha256"])
    if raw.parent!=boundary.parent or raw.stat().st_size!=acq["bytes"]:
        raise ValueError("source directory mismatch")
    manifest=cat.read_json(stage.read_regular(raw.parent,"manifest.json"))
    if any(manifest.get(k)!=v for k,v in acq.items()):
        raise ValueError("source manifest differs")
    md5=stage.read_regular(raw.parent,acq["sourceFile"]+".md5")
    if md5.read_text(encoding="utf-8").split()[0]!=acq["providerMd5"]:
        raise ValueError("provider checksum record differs")
    required=[(acq["sourceFile"],acq["sha256"]),("boundary.geojson",acq["boundarySha256"])]
    for evname,name,key in (
        ("node-search","staging.sqlite","stagingSha256"),
        ("node-search","staging-report.json","stagingReportSha256"),
        ("node-search","node-search.sqlite","sqliteSha256"),
        ("node-search","node-search-report.json","reportSha256"),
        ("area","poi-area.sqlite","sqliteSha256"),
        ("identity-indexed","poi-identity-links.sqlite","sqliteSha256"),
        ("attribute","attribute-candidates.jsonl","outputSha256"),
        ("target-attribute","target-attribute-candidates.jsonl","outputSha256"),
        ("target-plan","target-plan.json","planSha256"),
        ("hierarchy","hierarchy-report.json","reportSha256"),
        ("road-variants","road-variants-report.json","reportSha256"),
        ("position","position-hints.jsonl","outputSha256")):
        required.append((name,ev(evname)[key]))
    h=ev("hierarchy")
    for name,data in h["files"].items():
        required.append((name,data["sha256"]))
    for name,sha in required:
        locate(name,sha)
    batches={}
    initial=ev("wikidata-catalogue")
    extra=ev("target-fetch")
    for kind,e,n,total,report_name,report_sha in (
        ("initial",initial,109,5426,initial["reports"][-1]["file"],initial["reports"][-1]["sha256"]),
        ("additional",extra,18,857,extra["reportFile"],ev("target-attribute")["targetFetchReportSha256"])):
        p=locate("manifest.json",e["manifestSha256"])
        plan=cat.read_json(p)["batches"]
        if len(plan)!=n or sum(map(len,plan))!=total:
            raise ValueError("fixed batch counts differ")
        receipts=cat.load_checkpoints(p.parent,plan)
        if len(receipts)!=n:
            raise ValueError("incomplete raw checkpoints")
        rp=locate(report_name,report_sha)
        if rp.parent!=p.parent:
            raise ValueError("report not in checkpoint directory")
        batches[kind]=dict(batches=n,qids=total,manifestSha256=e["manifestSha256"])
    return dict(requiredFixedFiles=len(required),wikidata=batches)


def verify(expected,actual):
    if expected!=actual:
        raise ValueError("restored inventory differs")


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode",choices=("create","verify"))
    p.add_argument("root",type=Path)
    p.add_argument("manifest",type=Path)
    p.add_argument("--expected-manifest-sha256")
    args=p.parse_args()
    if not args.root.is_absolute() or not args.manifest.is_absolute() or args.root.is_symlink() or args.manifest.is_symlink():
        p.error("absolute nonsymlink paths required")
    root=args.root.resolve(strict=True)
    manifest=args.manifest.parent.resolve(strict=True)/args.manifest.name
    repo=BASE.parents[1]
    stage.separate(root,repo)
    stage.separate(root,manifest)
    stage.separate(repo,manifest)
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    rows=inventory(root)
    fixed=fixed_inputs(root,rows)
    verify(rows,inventory(root))
    if args.mode=="create":
        if args.expected_manifest_sha256:
            p.error("expected manifest hash is for verify only")
        data=dict(schema=SCHEMA,head=stage.run_git(repo,"rev-parse","HEAD"),
            status="local-inventory-only",missionEligible=False,
            licenses=["ODbL-1.0","CC0-1.0"],fixed=fixed,files=rows)
        with manifest.open("x",encoding="utf-8") as f:
            json.dump(data,f,ensure_ascii=False,indent=2)
            f.write("\n")
    else:
        if not args.expected_manifest_sha256 or stage.file_hash(manifest)!=args.expected_manifest_sha256:
            raise ValueError("trusted manifest hash required")
        data=cat.read_json(manifest)
        if data["schema"]!=SCHEMA or data["fixed"]!=fixed or data["missionEligible"] is not False:
            raise ValueError("manifest metadata differs")
        stage.run_git(repo,"merge-base","--is-ancestor",data["head"],stage.run_git(repo,"rev-parse","HEAD"))
        verify(data["files"],rows)
        if stage.file_hash(manifest)!=args.expected_manifest_sha256:
            raise ValueError("manifest changed")
    print(json.dumps(dict(schema=SCHEMA,mode=args.mode,manifestSha256=stage.file_hash(manifest),
        files=len(rows),bytes=sum(x["bytes"] for x in rows),fixed=fixed,missionEligible=False,
        status="inventory-created" if args.mode=="create" else "restored-files-identical",
        limitations=["all writers must be stopped; no external transfer performed",
                     "verify establishes byte equality, not independent proof of external download or data validity"]),indent=2))


if __name__=="__main__":
    main()
