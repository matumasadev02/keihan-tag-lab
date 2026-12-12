"""Generate a standalone Colab notebook for the locked B development pilot."""
import argparse
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
EXECUTE = '''import hashlib
repo, records, reports = prepare(EXPECTED_COMMIT, EXPERIMENT_NAME, AUTO_MOUNT)
script = "phase5-b-batch.mjs"
plan = node_json(repo, script, "plan")
if plan["finalLocked"] is not True or len(plan["groups"]) != 64 or plan["expectedMatches"] != 256:
    raise RuntimeError("Unexpected B development plan")
groups = plan["groups"]
if len({g["id"] for g in groups}) != 64 or any(g["split"] != "development" or g["seed"] not in range(100054, 100062) for g in groups):
    raise RuntimeError("Unexpected development groups")
def collect():
    value = node_json(repo, script, "collect", records)
    assert_origin(value["origin"], EXPECTED_COMMIT, plan["protocolHash"])
    if value["finalLocked"] is not True or value["expectedGroups"] != 64:
        raise RuntimeError("Unexpected collection")
    return value
def execute_group(g):
    value = node_json(repo, script, "run", records, g["id"], timeout=1800)
    assert_origin(value["origin"], EXPECTED_COMMIT, plan["protocolHash"])
    if value["group"] != g or len(value["rows"]) != 4 or not (records / (g["id"] + ".json")).is_file():
        raise RuntimeError("Missing durable B group")
    return 4
with writer_lock(records):
    existing = collect()
    tasks = [g for g in groups if g["id"] in set(existing["missing"])]
    completed = len(existing["records"]) * 4
    if len(tasks) * 4 + completed != 256:
        raise RuntimeError("Missing group index mismatch")
    print(f"Saved: {completed}/256 matches", flush=True)
    start = time.monotonic()
    with cf.ThreadPoolExecutor(max_workers=worker_count(WORKERS)) as pool:
        pending = {pool.submit(execute_group, g): g for g in tasks}
        try:
            while pending:
                done, _ = cf.wait(pending, timeout=10, return_when=cf.FIRST_COMPLETED)
                for f in done:
                    completed += f.result()
                    pending.pop(f)
                print(f"Saved: {completed}/256 matches; pending groups: {len(pending)}; elapsed: {time.monotonic()-start:.0f}s", flush=True)
        except BaseException:
            for f in pending:
                f.cancel()
            raise
    result = collect()
    if result["missing"] or len(result["records"]) != 64:
        raise RuntimeError("Incomplete B pilot")
    collection = reports / "b-pilot-collection.json"
    statistics = reports / "b-pilot-statistics.json"
    atomic_json(collection, result)
    stats = node_json(repo, "phase5-b-statistics.mjs", collection)
    assert_origin(stats["origin"], EXPECTED_COMMIT, plan["protocolHash"])
    if stats["finalLocked"] is not True or stats["receivedGroups"] != 64:
        raise RuntimeError("Unexpected B statistics")
    atomic_json(statistics, stats)
    files = {}
    for p in (collection, statistics):
        data = p.read_bytes()
        files[p.name] = {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
    manifest = {"origin": result["origin"], "finalLocked": True, "files": files, "groupHashes": result["fileHashes"]}
    atomic_json(reports / "b-pilot-manifest.json", manifest)
print(json.dumps(manifest, ensure_ascii=False, indent=2), flush=True)
print("Development only; complete saved groups are not proof of normal outcomes.", flush=True)
'''

def make(commit, name, workers):
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Use the reviewed integrated SHA")
    if not re.fullmatch(r"phase5-b-pilot-[A-Za-z0-9_-]{1,48}", name):
        raise ValueError("Use a dedicated phase5-b-pilot-* name")
    if type(workers) is not int or not 1 <= workers <= 4:
        raise ValueError("workers must be 1..4")
    common = (ROOT / "phase5_common.py").read_text(encoding="utf-8")
    config = f"EXPECTED_COMMIT = {commit!r}\nEXPERIMENT_NAME = {name!r}\nWORKERS = {workers}\nAUTO_MOUNT = True\n"
    cells = []
    for i, source in enumerate((config, common, EXECUTE)):
        compile(source, "b-pilot", "exec")
        cells.append(dict(cell_type="code", id=f"b-pilot-{i+1}", metadata={}, source=source.splitlines(keepends=True), execution_count=None, outputs=[]))
    return dict(cells=cells, nbformat=4, nbformat_minor=5, metadata=dict(kernelspec=dict(name="python3",language="python",display_name="Python 3"),language_info=dict(name="python")))

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--commit", required=True)
    p.add_argument("--name", required=True)
    p.add_argument("--workers", type=int, default=2)
    p.add_argument("--out", type=Path, required=True)
    a = p.parse_args()
    if a.out.suffix != ".ipynb":
        p.error("Expected .ipynb")
    n = make(a.commit,a.name,a.workers)
    a.out.parent.mkdir(parents=True,exist_ok=True)
    with a.out.open("x",encoding="utf-8",newline="\n") as f:
        json.dump(n,f,ensure_ascii=False,indent=2)
        f.write("\n")
if __name__ == "__main__":
    main()
