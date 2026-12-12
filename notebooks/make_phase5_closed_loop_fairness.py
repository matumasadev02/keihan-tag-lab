"""Create a standalone nbformat 4.5 execution notebook from a reviewed SHA."""
import argparse
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent

def make_notebook(commit):
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Pass the reviewed integrated experiment commit SHA")
    common = (ROOT / "phase5_common.py").read_text(encoding="utf-8")
    config = (
        "import os\n"
        f"EXPECTED_COMMIT = {commit!r}\n"
        'EXPERIMENT_NAME = "phase5-closed-loop-fairness-v1"\n'
        'WORKERS = int(os.environ.get("KEIHAN_WORKERS", "2"))\n'
        'AUTO_MOUNT = os.environ.get("KEIHAN_AUTO_MOUNT", "1") == "1"\n'
    )
    execute = '''repo, records, reports = prepare(EXPECTED_COMMIT, EXPERIMENT_NAME, AUTO_MOUNT)
script = "closed-loop-fairness-batch.mjs"
plan = node_json(repo, script, "plan")
groups = plan["groups"]
if plan["finalLocked"] is not True or len(groups) != 144 or plan["expectedMatches"] != 368:
    raise RuntimeError("Unexpected development-only plan")
with writer_lock(records):
    existing = node_json(repo, script, "collect", records)
    assert_origin(existing["origin"], EXPECTED_COMMIT, plan["protocolHash"])
    missing = set(existing["missing"])
    if not missing.issubset({g["id"] for g in groups}):
        raise RuntimeError("Unexpected missing group")
    tasks = [g for g in groups if g["id"] in missing]
    completed = existing["summary"]["receivedMatches"]
    start = time.monotonic()
    def execute_group(g):
        r = node_json(repo, script, "run", records, g["id"], timeout=1800)
        assert_origin(r["origin"], EXPECTED_COMMIT, plan["protocolHash"])
        if r["group"] != g or not (records / (g["id"] + ".json")).is_file():
            raise RuntimeError("Missing durable group")
        return len(g["conditions"])
    print(f"Saved: {completed}/368 matches", flush=True)
    with cf.ThreadPoolExecutor(max_workers=worker_count(WORKERS)) as pool:
        pending = {pool.submit(execute_group, g): g for g in tasks}
        try:
            while pending:
                done, _ = cf.wait(pending, timeout=10, return_when=cf.FIRST_COMPLETED)
                for future in done:
                    completed += future.result()
                    pending.pop(future)
                print(f"Saved: {completed}/368 matches; pending groups: {len(pending)}; "
                      f"elapsed: {time.monotonic()-start:.0f}s", flush=True)
        except BaseException:
            for future in pending:
                future.cancel()
            raise
    result = node_json(repo, script, "collect", records)
    assert_origin(result["origin"], EXPECTED_COMMIT, plan["protocolHash"])
    if result["missing"] or result["summary"]["receivedMatches"] != 368:
        raise RuntimeError("Incomplete result")
    atomic_json(reports / "closed-loop-fairness-collection.json", result)
    atomic_json(reports / "closed-loop-fairness-summary.json", result["summary"])
print("Saved:", reports, flush=True)
'''
    display_code = '''import pandas as pd
from IPython.display import display
frame = pd.json_normalize(result["summary"]["comparisons"])
print("Complete paired comparisons:", int(frame["normal"].sum()), "/", len(frame))
display(frame)
print("Development only; no final evaluation or formal adoption.")
'''
    sources = [
        ("markdown", "# Phase 5 - Live mission and fairness development\n\n144 groups / 368 matches. Review and merge the experiment before generating this notebook.\n"),
        ("code", config), ("markdown", "## Shared helpers\n"),
        ("code", common), ("markdown", "## Execute and resume\n"),
        ("code", execute), ("markdown", "## Results\n"), ("code", display_code),
    ]
    cells = []
    for i, (kind, source) in enumerate(sources):
        cell = dict(cell_type=kind, id=f"phase5-closed-loop-{i+1:02d}",
                    metadata={}, source=source.splitlines(keepends=True))
        if kind == "code":
            cell.update(execution_count=None, outputs=[])
            compile(source, cell["id"], "exec")
        cells.append(cell)
    return dict(cells=cells, nbformat=4, nbformat_minor=5,
                metadata=dict(kernelspec=dict(name="python3", language="python", display_name="Python 3"),
                              language_info=dict(name="python")))

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--commit", required=True)
    p.add_argument("--out", type=Path, required=True)
    args = p.parse_args()
    notebook = make_notebook(args.commit)
    if args.out.suffix != ".ipynb":
        p.error("--out must end in .ipynb")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    # Do not overwrite source notebooks or a previous run copy.
    with args.out.open("x", encoding="utf-8", newline="\n") as f:
        json.dump(notebook, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("Notebook ready:", args.out)

if __name__ == "__main__":
    main()
