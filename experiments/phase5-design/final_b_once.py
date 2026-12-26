"""Single authorized B cohort. A report is read-only and cannot start games."""
import argparse
import json
import os
import shutil
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor
from pathlib import Path

from final_b_pipeline import ROOT, Run, bridge, digest, encode, need, publish, require_private, sync

BASE = ROOT.parent/"keihan-b-1f0c6506"
WORKER = Path(__file__).with_name("final-b-worker.mjs").resolve()
SCHEDULE = "b86cf7eadb25d4892e60268f4f248660624fcab3a76b384792e15c330a8332b9"
PARALLEL = 4
# This cohort has already been generated. Later revisions can only re-audit it.
SOURCE = "9a2f85892a2cc5547c777a93bc29d9d9b322762f"
INDEX = "e799b417a2a5b5c9d287a85b6d1a59f9c2690004c9f9f3986867f6f496f44869"


class Cohort(Run):
    def validate_mode(self, mode):
        need(mode == "final", "reserved cohort only")

    def capture(self, key):
        need(self.root == BASE/"store" and not self.readonly, "one store only")
        return subprocess.run(["node", WORKER, key, self.binding, self.auditor["commit"]],
                              cwd=ROOT, check=True, stdout=subprocess.PIPE).stdout

    def read_all(self, entries):
        with ProcessPoolExecutor(PARALLEL) as pool:
            return {e["id"]: row for e, row in zip(entries, pool.map(self.read, entries, chunksize=8),
                                                   strict=True)}


def generate(metadata):
    # Exclusive even if a prior operator stopped before writing the first group.
    start, epoch = time.monotonic(), time.time()
    need(shutil.disk_usage(ROOT.parent).free >= 2**31, "free workspace")
    BASE.mkdir(mode=0o700)
    for child in ("store", "started", "receipts"):
        (BASE/child).mkdir(mode=0o700)
    run = Cohort(BASE/"store", "final", metadata, initialize=True)
    need(run.header["schedule"] == SCHEDULE and len(run.groups) == 1024, "plan drift")
    publish(BASE/"start.json", encode(dict(epoch=epoch, origin=run.auditor, binding=run.binding,
                                          workers=PARALLEL, maxSeconds=21600)))
    sync(BASE)
    stop = threading.Event()

    def save(key):
        if stop.is_set() or time.monotonic()-start >= 20400 or (BASE/"STOP").exists():
            stop.set()
            return
        try:
            receipt = run.save(key)
            publish(BASE/"receipts"/key, encode(receipt))
            sync(BASE/"receipts")
        except BaseException:
            stop.set()
            raise

    with ThreadPoolExecutor(PARALLEL) as pool:
        for i, _ in enumerate(pool.map(save, run.groups), 1):
            if not stop.is_set() and (i == 1 or i % 16 == 0):
                print(i, round(time.monotonic()-start, 2), flush=True)
    entries = [p.read_bytes() for key in run.groups if (p := BASE/"receipts"/key).exists()]
    index = b"".join(row+b"\n" for row in entries)
    publish(BASE/"index.jsonl", index)
    sync(BASE)
    print("index", len(entries), digest(index), flush=True)
    need(len(entries) == 1024, "incomplete, hold")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("commit")
    command = parser.add_subparsers(dest="command", required=True)
    command.add_parser("generate")
    report = command.add_parser("report")
    report.add_argument("directory", type=Path)
    report.add_argument("sha256")
    args = parser.parse_args()
    os.umask(0o077)
    need(sys.version_info[:2] == (3, 12), "Python 3.12")
    metadata = json.loads(bridge("contract"))
    need(args.commit == metadata["origin"]["commit"], "pinned checkout")
    if args.command == "generate":
        need(args.commit == SOURCE, "generation closed")
        generate(metadata)
    else:
        require_private(args.directory, directory=True)
        need(args.sha256 == INDEX, "original index")
        run = Cohort(args.directory/"store", "final", metadata, source=SOURCE)
        result = run.report(args.directory/"index.jsonl", args.sha256)
        print(encode(result).decode())


if __name__ == "__main__":
    main()
