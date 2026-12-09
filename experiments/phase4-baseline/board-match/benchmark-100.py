"""Measure three local execution modes on the fixed 100-match P01 workload."""

import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import statistics
import subprocess
import time


def run_checkpoint(output, label, workers, expected_reused=0, expected_new=100, *, checkpoint=None):
    checkpoint = checkpoint or output / label
    command = [
        "node", "experiments/phase4-baseline/board-match/run-checkpoint.mjs",
        str(checkpoint), str(workers), "50", str(expected_new),
    ]
    result_path = output / f"{label}.json"
    started = time.perf_counter()
    with result_path.open("wb") as result, subprocess.Popen(command, stdout=result) as child:
        _, status, usage = os.wait4(child.pid, 0)
        child.returncode = os.waitstatus_to_exitcode(status)
    elapsed = time.perf_counter() - started
    if child.returncode:
        raise subprocess.CalledProcessError(child.returncode, command)
    result = json.loads(result_path.read_bytes())
    expected_kind = "complete" if expected_reused + expected_new == 100 else "partial"
    if (result["kind"], result["reused"], result["executed"], result["failures"]) != (
        expected_kind, expected_reused, expected_new, []
    ):
        raise ValueError(f"{label}: unexpected checkpoint status")
    sample = {
        "wall_seconds": elapsed,
        "user_cpu_seconds": usage.ru_utime,
        "system_cpu_seconds": usage.ru_stime,
        "peak_rss_kib": usage.ru_maxrss,
    }
    return result, sample


def rows_sha256(rows):
    canonical = json.dumps(rows, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="path to a new directory for JSON and checkpoints")
    output = parser.parse_args().output.resolve()
    output.mkdir()
    samples = {workers: [] for workers in (0, 1, 3)}
    expected = None
    # Rotate measurement order. Every measured run has a new checkpoint directory.
    for round_number, modes in enumerate(((0, 1, 3), (1, 3, 0), (3, 0, 1)), start=1):
        for workers in modes:
            batch, sample = run_checkpoint(output, f"round-{round_number}-workers-{workers}", workers)
            if expected is None:
                expected = batch
            if batch["inputHash"] != expected["inputHash"] or batch["rows"] != expected["rows"]:
                raise ValueError(f"round {round_number}, workers {workers}: batch differs from serial")
            samples[workers].append(sample)

    checkpoint = output / "resume"
    first, _ = run_checkpoint(output, "resume-first", 2, expected_new=30, checkpoint=checkpoint)
    resumed, _ = run_checkpoint(output, "resume-final", 3, expected_reused=30, expected_new=70,
                               checkpoint=checkpoint)
    if first["rows"] != expected["rows"][:30] or resumed["rows"] != expected["rows"]:
        raise ValueError("resumed batch differs from serial")

    rows = expected["rows"]
    if [row["index"] for row in rows] != list(range(100)):
        raise ValueError("missing, duplicate or unordered trial indices")
    results = [row["match"]["result"] for row in rows]
    report = {
        "code_version": expected["config"]["codeVersion"],
        "input_hash": expected["inputHash"],
        "rows_sha256": rows_sha256(rows),
        "batches": sum(map(len, samples.values())),
        "failure_count": 0,
        "match_kinds": Counter(result["kind"] for result in results),
        "inning_reasons": Counter(inning["reason"] for result in results for inning in result["innings"]),
        "resumed": {"reused": resumed["reused"], "executed": resumed["executed"]},
        "samples": samples,
        "medians": {
            workers: {field: statistics.median(run[field] for run in runs) for field in runs[0]}
            for workers, runs in samples.items()
        },
    }
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
