"""Colab orchestration only; simulation and statistics stay in Node.js."""
import concurrent.futures as cf
import contextlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time
import uuid

REMOTE = "https://github.com/matumasadev02/keihan-tag-lab.git"
NODE = Path("/content/keihan-node-v22.14.0-linux-x64/bin/node")
DESIGN = "experiments/phase5-design"
MOUNT = Path("/content/drive")

def command(args, cwd=None, env=None, timeout=1800):
    # No shell expansion or credentials in arguments. stderr is intentionally
    # not echoed automatically (credential helpers may emit sensitive data).
    result = subprocess.run([str(x) for x in args], cwd=cwd, env=env,
                            capture_output=True, text=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError(f"Command {Path(str(args[0])).name} failed ({result.returncode})")
    return result.stdout

def json_command(args, cwd=None, timeout=1800):
    return json.loads(command(args, cwd=cwd, timeout=timeout))

def mount_drive(auto_mount=True):
    if not os.path.ismount(MOUNT):
        if not auto_mount:
            raise RuntimeError("Mount Drive first (CLI: colab drivemount)")
        from google.colab import drive
        drive.mount(str(MOUNT))
    if not os.path.ismount(MOUNT) or not (MOUNT / "MyDrive").is_dir():
        raise RuntimeError("Persistent Google Drive is not mounted")

def prepare(commit, experiment_name, auto_mount=True):
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Set the independently reviewed 40-character commit SHA")
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", experiment_name):
        raise ValueError("Invalid experiment directory name")
    mount_drive(auto_mount)
    repo = Path("/content") / ("keihan-tag-lab-" + commit)
    if not repo.exists():
        command(["git", "clone", "--no-checkout", REMOTE, repo])
    if command(["git", "remote", "get-url", "origin"], repo).strip() != REMOTE:
        raise RuntimeError("Unexpected repository remote")
    try:
        command(["git", "cat-file", "-e", commit + "^{commit}"], repo)
    except RuntimeError:
        command(["git", "fetch", "origin", commit], repo)
    # Fresh no-checkout clones have an empty index; do not overwrite an
    # existing modified checkout. A fresh clone can check out its first SHA.
    if command(["git", "ls-files"], repo).strip() and command(
        ["git", "status", "--porcelain", "--untracked-files=no"], repo
    ).strip():
        raise RuntimeError("Tracked checkout is dirty; use a clean clone")
    command(["git", "checkout", "--detach", commit], repo)
    if command(["git", "rev-parse", "HEAD"], repo).strip() != commit:
        raise RuntimeError("Commit mismatch")
    root = MOUNT / "MyDrive" / "keihan-tag-results" / experiment_name
    records, reports = root / "records", root / "reports"
    # The existing preflight checks persistent storage, Node release and tests.
    env = {**os.environ, "EXPECTED_COMMIT": commit, "OUT": str(records),
           "NODE_HOME": str(NODE.parent.parent)}
    print(command(["bash", f"{DESIGN}/colab-balance-preflight.sh"], repo, env))
    reports.mkdir(parents=True, exist_ok=True)
    return repo, records, reports

def atomic_json(path, value):
    path = Path(path)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent,
                                     prefix=".partial-", suffix=".tmp", delete=False) as f:
        tmp = Path(f.name)
        try:
            json.dump(value, f, ensure_ascii=False, allow_nan=False)
            f.write("\n")
            f.flush()
            os.fsync(f.fileno())
        except BaseException:
            tmp.unlink(missing_ok=True)
            raise
    try:
        expected = tmp.read_bytes()
        os.replace(tmp, path)
        if path.read_bytes() != expected:
            raise RuntimeError(f"Saved report readback mismatch: {path.name}")
    finally:
        tmp.unlink(missing_ok=True)

@contextlib.contextmanager
def writer_lock(records):
    # Local/mounted-filesystem guard, not a distributed lease. Do not use
    # multiple runtimes or manually alter a lock while any writer is active.
    lock = records / ".notebook-writer"
    owner = lock / ("owner-" + uuid.uuid4().hex)
    try:
        lock.mkdir()
    except FileExistsError:
        raise RuntimeError(f"Writer lock exists: {lock}. Check for active workers.")
    # Leave an incomplete lock for operator inspection if initialization fails.
    with owner.open("x", encoding="utf-8") as f:
        f.write(owner.name + "\n")
        f.flush()
        os.fsync(f.fileno())

    def release():
        try:
            if set(lock.iterdir()) != {owner} or owner.read_text(encoding="utf-8") != owner.name + "\n":
                raise RuntimeError("Writer lock ownership changed; no cleanup attempted")
            owner.unlink()
            lock.rmdir()
        except OSError as exc:
            raise RuntimeError("Writer lock cleanup failed or disappeared; verify saved results and runtime before retrying") from exc

    try:
        yield
    except BaseException as exc:
        # Never hide the original worker/save error behind a cleanup error.
        try:
            release()
        except Exception as cleanup:
            exc.add_note(f"Writer lock cleanup also failed: {cleanup}")
        raise
    else:
        release()

def worker_count(requested=2):
    if type(requested) is not int or requested < 1:
        raise ValueError("workers must be a positive integer")
    available = len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else (os.cpu_count() or 1)
    return min(requested, available)

def parallel_tasks(tasks, execute, completed=0, workers=2, units=1):
    """Tasks are disjoint; a successful return means a durable result."""
    total = completed + len(tasks)
    start = time.monotonic()
    print(f"Saved: {completed * units}/{total * units} trials", flush=True)
    with cf.ThreadPoolExecutor(max_workers=worker_count(workers)) as pool:
        futures = {pool.submit(execute, task): task for task in tasks}
        try:
            for future in cf.as_completed(futures):
                future.result()
                completed += 1
                print(f"Saved: {completed * units}/{total * units} trials; "
                      f"elapsed {time.monotonic() - start:.1f}s", flush=True)
        except BaseException:
            for future in futures:
                future.cancel()
            # Executor waits for already-running tasks before releasing lock.
            raise

def node_json(repo, script, *args, timeout=1800):
    return json_command([NODE, f"{DESIGN}/{script}", *args], repo, timeout)

def assert_origin(origin, commit, protocol_hash):
    if not origin or (origin.get("commit"), origin.get("protocolHash"),
                      origin.get("node"), origin.get("platform"), origin.get("arch")) != (
                          commit, protocol_hash, "v22.14.0", "linux", "x64"):
        raise RuntimeError("Result provenance differs from this fixed experiment")

def development_plan(repo, records):
    plan = node_json(repo, "balance-batch.mjs", "plan", records)
    if (plan["protocol"]["final"]["locked"] is not True or
        plan["protocol"]["predictionOptions"] != {
            "aggregatePredictionContext": True, "maxPredictionStates": 20000
        } or plan["developmentGroups"] != 64):
        raise RuntimeError("Reviewed development protocol is not fixed")
    return plan

def collect_development(repo, records, commit, plan):
    result = node_json(repo, "balance-batch.mjs", "collect", records)
    if result["complete"]:
        assert_origin(result["origin"], commit, plan["protocolHash"])
    return result

def run_development(repo, records, reports, commit, workers=2):
    plan = development_plan(repo, records)
    with writer_lock(records):
        existing = collect_development(repo, records, commit, plan)
        # Import the authoritative group assignment rather than duplicating
        # its hashing or ordering in Python. 64 shards = one group per worker.
        groups = json_command([NODE, "--input-type=module", "-e",
            "import {buildGroups} from './experiments/phase5-design/balance-batch.mjs'; "
            "console.log(JSON.stringify(buildGroups()));"], repo)
        if len(groups) != 64 or len({g["id"] for g in groups}) != 64:
            raise RuntimeError("Unexpected group plan")
        tasks = [i for i,g in enumerate(groups) if not (records / (g["id"] + ".json")).exists()]
        if existing["complete"] != 64 - len(tasks):
            raise RuntimeError("Saved group count mismatch")
        def execute(i):
            node_json(repo, "balance-batch.mjs", "run", records, "64", str(i))
            if not (records / (groups[i]["id"] + ".json")).is_file():
                raise RuntimeError("Missing durable group")
        parallel_tasks(tasks, execute, existing["complete"], workers, 4)
        result = collect_development(repo, records, commit, plan)
        if result["complete"] != 64:
            raise RuntimeError("Incomplete development run")
        atomic_json(reports / "development-collection.json", result)
        return result

def run_budget(repo, records, reports, commit, workers=2):
    plan = node_json(repo, "prediction-budget-batch.mjs", "plan")
    cases = plan["cases"]
    if len(cases) != 16 or len({c["id"] for c in cases}) != 16:
        raise RuntimeError("Unexpected budget plan")
    with writer_lock(records):
        existing = node_json(repo, "prediction-budget-batch.mjs", "collect", records)
        assert_origin(existing["origin"], commit, plan["protocolHash"])
        tasks = [c for c in cases if not (records / (c["id"] + ".json")).exists()]
        if existing["received"] != 16 - len(tasks):
            raise RuntimeError("Saved case count mismatch")
        def execute(c):
            result = node_json(repo, "prediction-budget-batch.mjs", "case", c["id"], timeout=300)
            assert_origin(result["origin"], commit, plan["protocolHash"])
            row = result["row"]
            if (result["schema"] != "phase5-budget-case-v1" or result["id"] != c["id"] or
                row["teamCount"] != c["teamCount"] or row["seed"] != c["seed"] or
                row["profile"] != "reference" or row["mode"] != "avoidance" or
                row["encounter"] != "verified"):
                raise RuntimeError("Budget case mismatch")
            atomic_json(records / (c["id"] + ".json"), result)
        parallel_tasks(tasks, execute, existing["received"], workers)
        result = node_json(repo, "prediction-budget-batch.mjs", "collect", records)
        if not result["complete"]:
            raise RuntimeError("Incomplete budget run")
        atomic_json(reports / "prediction-budget-summary.json", result)
        return result

def analyze(repo, records, reports, commit):
    plan = development_plan(repo, records)
    with writer_lock(records):
        collection = collect_development(repo, records, commit, plan)
        if not collection["complete"]:
            raise RuntimeError("No experiment results")
        atomic_json(reports / "development-collection.json", collection)
        result = node_json(repo, "balance-statistics.mjs", "collection",
                           reports / "development-collection.json")
        atomic_json(reports / "development-statistics.json", result)
        return result
