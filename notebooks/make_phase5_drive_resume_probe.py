"""Create a standalone, two-group development-only Drive probe notebook."""
import argparse
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
EXECUTE = '''import hashlib
repo, records, reports = prepare(EXPECTED_COMMIT, EXPERIMENT_NAME, AUTO_MOUNT)
script = "closed-loop-fairness-batch.mjs"
plan = node_json(repo, script, "plan")
if plan["finalLocked"] is not True or len(plan["groups"]) != 144 or plan["expectedMatches"] != 368:
    raise RuntimeError("Unexpected development-only plan")
groups = [g for g in plan["groups"] if g["kind"] == "mission" and
          g["profile"] == "reference" and g["seed"] == 100054 and
          g["issue"] == 1 and g["window"] == 600]
if len(groups) != 2 or {g["teamCount"] for g in groups} != {2, 3}:
    raise RuntimeError("Unexpected probe groups")
groups.sort(key=lambda g: g["teamCount"])
a, b = groups
marker = reports / "resume-probe-stage1.json"
result_file = reports / "resume-probe-result.json"
def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def path(g):
    return records / (g["id"] + ".json")
def collect():
    c = node_json(repo, script, "collect", records)
    assert_origin(c["origin"], EXPECTED_COMMIT, plan["protocolHash"])
    if not set(x["group"]["id"] for x in c["records"]).issubset({a["id"], b["id"]}):
        raise RuntimeError("Unexpected probe data")
    return c
def run(g):
    x = node_json(repo, script, "run", records, g["id"])
    assert_origin(x["origin"], EXPECTED_COMMIT, plan["protocolHash"])
    if x["group"] != g or not path(g).is_file():
        raise RuntimeError("Group save mismatch")
    return x
def saved():
    m = json.loads(marker.read_text(encoding="utf-8"))
    assert_origin(m["origin"], EXPECTED_COMMIT, plan["protocolHash"])
    if m["group"] != a["id"] or sha(path(a)) != m["sha256"]:
        raise RuntimeError("Stage 1 data changed")
    return m
class IntentionalStop(Exception):
    pass
if STAGE == "first":
    try:
        with writer_lock(records):
            c = collect()
            if c["records"] or marker.exists() or result_file.exists():
                raise RuntimeError("Use a fresh probe directory")
            try:
                with writer_lock(records):
                    raise AssertionError("Overlapping writer accepted")
            except RuntimeError as exc:
                if "Writer lock exists" not in str(exc):
                    raise
            run(a)
            atomic_json(marker, {"origin": c["origin"], "group": a["id"], "sha256": sha(path(a))})
            raise IntentionalStop("Controlled stop after first durable group")
    except IntentionalStop as exc:
        if getattr(exc, "__notes__", []):
            raise
        print("Controlled stop recorded. Stop runtime before resume.", flush=True)
elif STAGE == "resume":
    with writer_lock(records):
        c = collect()
        if {x["group"]["id"] for x in c["records"]} != {a["id"]} or result_file.exists():
            raise RuntimeError("Expected exactly the stage 1 checkpoint")
        m = saved()
        run(a)  # authoritative resume path must return existing record
        if sha(path(a)) != m["sha256"]:
            raise RuntimeError("Completed group was changed")
        run(b)
        c = collect()
        if {x["group"]["id"] for x in c["records"]} != {a["id"], b["id"]}:
            raise RuntimeError("Probe groups missing")
        atomic_json(result_file, {"origin": c["origin"], "groups": {g["id"]: sha(path(g)) for g in groups},
                    "stage1MarkerSha256": sha(marker), "normalRows": sum(row["normal"] for x in c["records"] for row in x["rows"])})
elif STAGE == "verify":
    # Read-only with respect to records/reports (prepare may create directories).
    # Operator must stop all earlier sessions before verification.
    if (records / ".notebook-writer").exists():
        raise RuntimeError("Writer lock remains; no automatic recovery")
    c = collect()
    m = saved()
    v = json.loads(result_file.read_text(encoding="utf-8"))
    assert_origin(v["origin"], EXPECTED_COMMIT, plan["protocolHash"])
    if len(c["records"]) != 2 or v["groups"] != {g["id"]: sha(path(g)) for g in groups} or v["stage1MarkerSha256"] != sha(marker):
        raise RuntimeError("Independent mount readback mismatch")
    if v["normalRows"] != sum(row["normal"] for x in c["records"] for row in x["rows"]):
        raise RuntimeError("Normal row count mismatch")
    print(json.dumps(v, ensure_ascii=False, indent=2), flush=True)
    print("Verified report SHA256:", sha(result_file), flush=True)
else:
    raise RuntimeError("Unknown stage")
if (records / ".notebook-writer").exists():
    raise RuntimeError("Writer lock remains")
print("Probe stage completed:", STAGE, flush=True)
'''

def make(commit, name, stage):
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Use the reviewed integrated SHA")
    if not re.fullmatch(r"phase5-drive-probe-[A-Za-z0-9_-]{1,48}", name):
        raise ValueError("Use a fresh phase5-drive-probe-* name")
    if stage not in ("first", "resume", "verify"):
        raise ValueError("Unknown stage")
    common = (ROOT / "phase5_common.py").read_text(encoding="utf-8")
    config = f"EXPECTED_COMMIT = {commit!r}\nEXPERIMENT_NAME = {name!r}\nSTAGE = {stage!r}\nAUTO_MOUNT = True\n"
    cells = []
    for i, source in enumerate((config, common, EXECUTE)):
        compile(source, "drive-probe", "exec")
        cells.append(dict(cell_type="code", id=f"drive-probe-{i+1}", metadata={}, source=source.splitlines(keepends=True), execution_count=None, outputs=[]))
    return dict(cells=cells, nbformat=4, nbformat_minor=5, metadata=dict(kernelspec=dict(name="python3",language="python",display_name="Python 3"),language_info=dict(name="python")))

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--commit", required=True)
    p.add_argument("--name", required=True)
    p.add_argument("--stage", choices=("first","resume","verify"), required=True)
    p.add_argument("--out", type=Path, required=True)
    a = p.parse_args()
    if a.out.suffix != ".ipynb":
        p.error("Expected .ipynb")
    n = make(a.commit,a.name,a.stage)
    a.out.parent.mkdir(parents=True,exist_ok=True)
    with a.out.open("x",encoding="utf-8",newline="\n") as f:
        json.dump(n,f,ensure_ascii=False,indent=2)
        f.write("\n")
if __name__ == "__main__":
    main()
