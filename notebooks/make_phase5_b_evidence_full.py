"""Generate a fixed-HEAD, 64-group development-only Drive evidence probe."""
import argparse
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
EXECUTE = '''import hashlib
import shutil
repo, records, reports = prepare(EXPECTED_COMMIT, EXPERIMENT_NAME, AUTO_MOUNT)
protocol = "1e0b4c530b17d6e77221e22dbdf10af193273c07836b9c926f3b06e49dc53e76"
ids = [f"development-{p}-{n}-{seed}" for p in ("reference","later","frequent","original")
       for n in (2,3) for seed in range(100054,100062)]
script = "phase5-b-evidence-dev.mjs"
receipt = reports / "development-receipt.json"
def signature(path):
    raw = path.read_bytes()
    return {"bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}
def collect(directory):
    c = node_json(repo, script, "collect", directory)
    assert_origin(c["origin"], EXPECTED_COMMIT, protocol)
    if c["finalLocked"] is not True or c["authorization"] is not False or c["expectedGroups"] != 64:
        raise RuntimeError("Unexpected development evidence scope")
    return c
def present(c):
    return {e["id"] for e in c["entries"]}
def run(key):
    result = node_json(repo, script, "run", records, key, timeout=1800)
    if result["id"] != key or signature(records / (key+".json")) != {k: result[k] for k in ("bytes", "sha256")}:
        raise RuntimeError("Group save mismatch")
def inspect(directory):
    env = dict(os.environ, PATH=str(NODE.parent)+os.pathsep+os.environ["PATH"])
    value = json.loads(command(["python3", repo / DESIGN / "development_receipt.py",
                                directory, "--origin-commit", EXPECTED_COMMIT], cwd=repo, env=env))
    if (value["matches"] != 256 or not value["inventoryComplete"] or value["authorization"] is not False
            or value["decision"] != "hold" or value["finalLocked"] is not True):
        raise RuntimeError("Receipt scope")
    return value

with writer_lock(reports):
    if STAGE == "run":
        records.mkdir(exist_ok=True)
        if receipt.exists():
            raise RuntimeError("Completed run. Use verify.")
        if any(records.iterdir()):
            before = collect(records)
            todo = before["missing"]
            if set(todo) != set(ids)-present(before):
                raise RuntimeError("Plan mismatch")
        else:
            todo = ids
        for i,key in enumerate(todo,1):
            run(key)
            print(i, "/", len(todo), flush=True)
        if present(collect(records)) != set(ids):
            raise RuntimeError("Incomplete inventory")
        result = inspect(records)
        atomic_json(receipt, result)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            saved = json.loads(receipt.read_bytes())
            local = Path(tmp) / "records"
            if any(p.is_symlink() or not p.is_file() for p in records.iterdir()):
                raise RuntimeError("Unexpected file")
            shutil.copytree(records, local)
            result = inspect(local)
            if result != saved:
                raise RuntimeError("Restored receipt differs")
    print(STAGE, result["matches"], result["reasons"], result["decision"])
'''

def make(commit, name, stage):
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Use an independently reviewed integrated SHA")
    if not re.fullmatch(r"phase5-b-evidence-full-[A-Za-z0-9_-]{1,48}", name):
        raise ValueError("Use a dedicated phase5-b-evidence-full-* name")
    if stage not in ("run", "verify"):
        raise ValueError("Unknown stage")
    common = (ROOT / "phase5_common.py").read_text(encoding="utf-8")
    config = f"EXPECTED_COMMIT = {commit!r}\nEXPERIMENT_NAME = {name!r}\nSTAGE = {stage!r}\nAUTO_MOUNT = True\n"
    cells = []
    for i, source in enumerate((config, common, EXECUTE)):
        compile(source, "b-evidence-full", "exec")
        cells.append(dict(cell_type="code", id=f"b-evidence-full-{i+1}", metadata={},
                          source=source.splitlines(keepends=True), execution_count=None, outputs=[]))
    return dict(cells=cells, nbformat=4, nbformat_minor=5,
                metadata=dict(kernelspec=dict(name="python3", language="python", display_name="Python 3"),
                              language_info=dict(name="python")))

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--commit", required=True)
    p.add_argument("--name", required=True)
    p.add_argument("--stage", choices=("run","verify"), required=True)
    p.add_argument("--out", type=Path, required=True)
    a = p.parse_args()
    if a.out.suffix != ".ipynb":
        p.error("Expected .ipynb")
    n = make(a.commit, a.name, a.stage)
    a.out.parent.mkdir(parents=True, exist_ok=True)
    with a.out.open("x", encoding="utf-8", newline="\n") as f:
        json.dump(n, f, ensure_ascii=False, indent=2)
        f.write("\n")

if __name__ == "__main__":
    main()

