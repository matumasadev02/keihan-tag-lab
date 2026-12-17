"""Generate a fixed-HEAD, two-group development-only Drive evidence probe."""
import argparse
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
EXECUTE = '''import hashlib
import shutil
repo, records, reports = prepare(EXPECTED_COMMIT, EXPERIMENT_NAME, AUTO_MOUNT)
protocol = "1e0b4c530b17d6e77221e22dbdf10af193273c07836b9c926f3b06e49dc53e76"
ids = ["development-reference-2-100054", "development-reference-3-100054"]
script = "phase5-b-evidence-dev.mjs"
index = reports / "evidence-collection.json"
manifest_path = reports / "evidence-probe-manifest.json"
stage1 = reports / "evidence-probe-stage1.json"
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
def independent(directory, path):
    return json_command(["python3", repo / DESIGN / "audit_b_development_evidence.py", directory, path], repo)
def restore():
    # Read persisted Drive files into a fresh local directory. The old
    # operator must have stopped all writers before verify is started.
    manifest = json.loads(manifest_path.read_bytes())
    assert_origin(manifest["origin"], EXPECTED_COMMIT, protocol)
    if manifest["finalLocked"] is not True or manifest["authorization"] is not False:
        raise RuntimeError("Unexpected manifest")
    expected = {"records/DEVELOPMENT-EVIDENCE.marker", "reports/evidence-collection.json",
                "reports/evidence-probe-stage1.json"} | {"records/"+key+".json" for key in ids}
    if set(manifest["files"]) != expected:
        raise RuntimeError("Unexpected file inventory")
    with tempfile.TemporaryDirectory(prefix="phase5-evidence-restore-") as tmp:
        local = Path(tmp)
        for rel, sig in manifest["files"].items():
            source = records.parent / rel
            target = local / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
            if signature(target) != sig:
                raise RuntimeError("External restore mismatch: "+rel)
        c = collect(local / "records")
        saved_index = local / "reports" / index.name
        if c != json.loads(saved_index.read_bytes()) or present(c) != set(ids):
            raise RuntimeError("Restored collection mismatch")
        m = json.loads((local / "reports" / stage1.name).read_bytes())
        if m["id"] != ids[0] or m["signature"] != signature(local / "records" / (ids[0]+".json")):
            raise RuntimeError("Resume checkpoint mismatch")
        audit = independent(local / "records", saved_index)
        if audit["receivedGroups"] != 2 or audit["finalLocked"] is not True or audit["authorization"] is not False:
            raise RuntimeError("Independent restored audit incomplete")
        return {"schema": "phase5-b-evidence-drive-probe-v1", "origin": manifest["origin"],
                "finalLocked": True, "authorization": False, "restoredFiles": len(expected),
                "manifestSha256": signature(manifest_path)["sha256"],
                "files": manifest["files"], "audit": audit,
                "limitations": ["development only", "operator must verify separate stopped runtime",
                                "not a final evaluation or independent legality proof"]}
if STAGE == "first":
    # Lock belongs in reports, not records: records reject extra files.
    with writer_lock(reports):
        if list(records.iterdir()) or stage1.exists() or index.exists() or manifest_path.exists():
            raise RuntimeError("Use a fresh evidence probe directory")
        run(ids[0])
        c = collect(records)
        if present(c) != {ids[0]}:
            raise RuntimeError("Unexpected first-stage groups")
        atomic_json(stage1, {"origin": c["origin"], "id": ids[0], "signature": signature(records / (ids[0]+".json"))})
    print("First stage saved. Stop this runtime before resume.", flush=True)
elif STAGE == "resume":
    with writer_lock(reports):
        if index.exists() or manifest_path.exists():
            raise RuntimeError("Resume outputs already exist; use verify")
        m = json.loads(stage1.read_bytes())
        assert_origin(m["origin"], EXPECTED_COMMIT, protocol)
        if m["id"] != ids[0] or present(collect(records)) != {ids[0]} or m["signature"] != signature(records / (ids[0]+".json")):
            raise RuntimeError("Expected intact first checkpoint")
        run(ids[0])
        if m["signature"] != signature(records / (ids[0]+".json")):
            raise RuntimeError("Completed group rewritten")
        run(ids[1])
        c = collect(records)
        if present(c) != set(ids):
            raise RuntimeError("Probe groups incomplete")
        atomic_json(index, c)
        audit = independent(records, index)
        if audit["receivedGroups"] != 2:
            raise RuntimeError("Independent audit incomplete")
        paths = [records / "DEVELOPMENT-EVIDENCE.marker", stage1, index] + [records/(key+".json") for key in ids]
        atomic_json(manifest_path, {"origin": c["origin"], "finalLocked": True, "authorization": False,
                                   "files": {str(p.relative_to(records.parent)): signature(p) for p in paths}})
    print("Resume complete; stop this runtime before verify.", flush=True)
elif STAGE == "verify":
    if (reports / ".notebook-writer").exists():
        raise RuntimeError("Writer lock exists; no automatic recovery")
    result = restore()
    print(json.dumps(result, ensure_ascii=False, indent=2), flush=True)
else:
    raise RuntimeError("Unknown stage")
'''

def make(commit, name, stage):
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Use an independently reviewed integrated SHA")
    if not re.fullmatch(r"phase5-b-evidence-probe-[A-Za-z0-9_-]{1,48}", name):
        raise ValueError("Use a dedicated phase5-b-evidence-probe-* name")
    if stage not in ("first", "resume", "verify"):
        raise ValueError("Unknown stage")
    common = (ROOT / "phase5_common.py").read_text(encoding="utf-8")
    config = f"EXPECTED_COMMIT = {commit!r}\nEXPERIMENT_NAME = {name!r}\nSTAGE = {stage!r}\nAUTO_MOUNT = True\n"
    cells = []
    for i, source in enumerate((config, common, EXECUTE)):
        compile(source, "b-evidence-probe", "exec")
        cells.append(dict(cell_type="code", id=f"b-evidence-probe-{i+1}", metadata={},
                          source=source.splitlines(keepends=True), execution_count=None, outputs=[]))
    return dict(cells=cells, nbformat=4, nbformat_minor=5,
                metadata=dict(kernelspec=dict(name="python3", language="python", display_name="Python 3"),
                              language_info=dict(name="python")))

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--commit", required=True)
    p.add_argument("--name", required=True)
    p.add_argument("--stage", choices=("first","resume","verify"), required=True)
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
