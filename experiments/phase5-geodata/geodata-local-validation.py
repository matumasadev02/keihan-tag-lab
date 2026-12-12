"""Run reviewed offline geodata probes, keep their reports outside the fixed source tree."""
import argparse
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import time

BASE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("geo",BASE/"geodata-inspect.py")
geo=importlib.util.module_from_spec(spec)
spec.loader.exec_module(geo)


def write(path,data):
    with path.open("x",encoding="utf-8") as f:
        json.dump(data,f,ensure_ascii=False,indent=2)
        f.write("\n")


class Runner:
    def __init__(self,root,out):
        self.root=root
        self.out=out
        self.tasks=[]
        self.done={}

    def locate(self,name,sha):
        return geo.locate(self.root,name,sha)

    def call(self,label,script,args):
        path=BASE/script
        if not path.is_file():
            raise ValueError("required script not integrated: "+script)
        print("[validation] "+label,file=sys.stderr,flush=True)
        stdout=self.out/(label+".stdout.json")
        stderr=self.out/(label+".stderr.txt")
        with stdout.open("xb") as so,stderr.open("xb") as se:
            result=subprocess.run([sys.executable,"-B",str(path),*map(str,args)],cwd=geo.REPO,
                                  stdout=so,stderr=se,check=False)
        if result.returncode!=0:
            raise RuntimeError("child exit "+str(result.returncode))
        return json.loads(stdout.read_text(encoding="utf-8"))

    def task(self,name,fn,requires=()):
        t=time.perf_counter()
        row=dict(task=name,status="blocked",elapsedSeconds=0)
        if any(not self.done.get(dep,False) for dep in requires):
            row["reason"]="dependency-failed"
        else:
            try:
                reports=fn()
                row["reports"]=[]
                for p in reports:
                    if p.is_symlink() or not p.is_file() or self.out not in p.resolve().parents:
                        raise ValueError("missing or invalid report")
                    row["reports"].append(dict(file=p.relative_to(self.out).as_posix(),
                        bytes=p.stat().st_size,sha256=geo.stage.file_hash(p)))
                row["status"]="completed"
            except Exception as e:
                row["status"]="failed"
                row["errorType"]=type(e).__name__
                row["reason"]=str(e)
        row["elapsedSeconds"]=time.perf_counter()-t
        self.done[name]=row["status"]=="completed"
        self.tasks.append(row)

    def candidate_inputs(self):
        pe=json.loads((BASE/"poi-frontier-priority-evidence-2026-12-12.json").read_text(encoding="utf-8"))
        he=geo.evidence("hierarchy")
        return [self.locate("priority-report.json",pe["reportSha256"]).parent,
            self.locate("hierarchy-report.json",he["reportSha256"]).parent,
            self.locate("attribute-candidates.jsonl",he["initialAttributeSha256"]).parent,
            self.locate("target-attribute-candidates.jsonl",he["additionalAttributeSha256"]).parent]

    def candidate(self):
        p=self.out/"frontier-candidates.json"
        result=self.call("candidate","poi-frontier-candidate-plan.py",[*self.candidate_inputs(),p,"--budget",200])
        if result.get("fetchAuthorized") is not False or result.get("selected")!=200:
            raise ValueError("candidate scope mismatch")
        return [p]

    def preflight(self):
        c=self.out/"frontier-candidates.json"
        p=self.out/"frontier-preflight.json"
        result=self.call("preflight","frontier-fetch-preflight.py",
                         [c,*self.candidate_inputs(),p,"--candidate-sha",geo.stage.file_hash(c)])
        if result.get("status")!="preflight-only":
            raise ValueError("preflight scope mismatch")
        return [p]

    def entrance(self):
        road=geo.evidence("road-variants")
        contact=geo.evidence("entrance-contact")
        staging=self.locate("staging.sqlite",road["stagingSha256"]).parent
        variants=self.locate("road-variants-report.json",road["reportSha256"]).parent
        contacts=self.locate("entrance-contact-report.json",contact["reportSha256"]).parent
        p=self.out/"entrance-variants"
        result=self.call("entrance-variants","foot-entrance-variants.py",[staging,variants,contacts,p])
        if result.get("missionEligible") is not False:
            raise ValueError("entrance scope mismatch")
        # Large SQLite outputs are retained locally; only report metadata is listed.
        return [p/"entrance-variants-report.json"]

    def spatial(self):
        snap=self.call("spatial-snapshot","geodata-spatial-query.py",["--root",self.root,"--snapshot"])
        q=self.out/"spatial-request.json"
        write(q,dict(queryId="fixed-station-artwork",snapshotId=snap["snapshotId"],
                     scope=dict(stationIds=["jr_kyoto","jr_takatsuki","jr_osaka"],radiusM=1000),
                     limit=20,filters={"tag":{"key":"tourism","value":"artwork"}}))
        result=self.call("spatial","geodata-spatial-query.py",["--root",self.root,"--query",q])
        if result.get("missionEligible") is not False or result.get("stationCount")!=3:
            raise ValueError("spatial scope mismatch")
        return [q,self.out/"spatial.stdout.json"]

    def report_task(self,label,script,filename,expected_schema):
        p=self.out/filename
        self.call(label,script,["--root",self.root,p])
        data=json.loads(p.read_text(encoding="utf-8"))
        if data.get("schema")!=expected_schema or data.get("missionEligible") is not False:
            raise ValueError("report scope mismatch")
        return [p]

    def run(self):
        self.task("candidate",self.candidate)
        self.task("preflight",self.preflight,requires=("candidate",))
        self.task("ledger",lambda:self.report_task("ledger","station-connection-ledger.py",
            "station-ledger.json","phase5-station-connection-ledger-baseline-v1"))
        self.task("entrance-variants",self.entrance)
        self.task("spatial",self.spatial)
        self.task("routes",lambda:self.report_task("routes","foot-fixed-route-probes.py",
            "routes.json","phase5-fixed-route-probes-v1"))
        self.task("semantic-benchmark",lambda:self.report_task("semantic-benchmark",
            "geodata-semantic-benchmark.py","semantic-benchmark.json","phase5-geodata-semantic-benchmark-v1"))
        return self.tasks


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=geo.ROOT)
    p.add_argument("output",type=Path)
    a=p.parse_args()
    if not a.root.is_absolute() or not a.output.is_absolute():
        raise ValueError("absolute paths required")
    root=a.root.resolve(strict=True)
    out=a.output.parent.resolve(strict=True)/a.output.name
    for x,y in ((root,out),(geo.REPO,out),(geo.REPO,root)):
        geo.stage.separate(x,y)
    if out.exists() or out.is_symlink() or geo.stage.run_git(geo.REPO,"status","--porcelain"):
        raise ValueError("new output and clean checkout required")
    head=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")
    out.mkdir(mode=0o700)
    runner=Runner(root,out)
    tasks=runner.run()
    stable=geo.stage.run_git(geo.REPO,"rev-parse","HEAD")==head and not geo.stage.run_git(geo.REPO,"status","--porcelain")
    complete=stable and all(t["status"]=="completed" for t in tasks)
    result=dict(schema="phase5-geodata-local-validation-v1",head=head,
                status="diagnostics-completed" if complete else "incomplete",
                checkoutUnchanged=stable,tasks=tasks,fetchAuthorized=False,missionEligible=False,
                limitations=["offline only; completed means reports produced, not exit criteria passed",
                    "no external backup, fetch or permission check; no browser UI test",
                    "output data and original input tree must be backed up separately for final freeze"])
    write(out/"validation-summary.json",result)
    print(json.dumps(result,ensure_ascii=False,indent=2))
    if not complete:
        raise SystemExit(1)


if __name__=="__main__":
    main()
