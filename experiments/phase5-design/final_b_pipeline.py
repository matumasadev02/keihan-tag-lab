"""Locked B pipeline. Run from the pinned repository with owner-only, external storage."""
import argparse
import gzip
import json
import os
import re
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

from audit_b_development_evidence import expected_groups, need, summarize
from audit_capture_timing import measure
from audit_h4_development import count
from audit_h5_joint import check_regions, coverage
from audit_private_decisions import check_case, read_bound, require_private
from final_b_audit_join import AuditFixtures, LOCK, REQUIRED, SCENARIOS
from final_b_statistics import evaluate
from final_b_synthetic_store import digest, encode, plan, publish

ROOT = Path(__file__).resolve().parents[2]
BRIDGE = Path(__file__).with_name("final-b-evidence.mjs").resolve()
CLOCK = "1f0c6506282632f7aacd638ee4f7ca0ce9982bff03a664c62944327b41d491e3"
MODES = ("development", "safety", "final", *("fixture-"+s for s in SCENARIOS))


def bridge(*args, raw=None):
    return subprocess.run(["node", BRIDGE, *args], cwd=ROOT, check=True, input=raw,
                          stdout=subprocess.PIPE).stdout


def sync(root):
    fd = os.open(root, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def abnormal_case(case, verified):
    """Preserve costs and exclude metrics. No automatic clearance of an abnormal trace."""
    result = case["match"]["result"]
    need(result["kind"] != "normal" or any(e["kind"] == "settlement" and e["status"] == "exception"
                                           for e in result["timeline"]), "abnormal classification")
    prediction = None
    if case["condition"]["hunterMode"] == "belief":
        rows = [a["predictionAudit"] for b in result["boardInnings"] for a in b["researchActions"]]
        need(all(type(a["required"]) is bool and type(a["budgetExhausted"]) is bool and
                 (not a["budgetExhausted"] or a["required"]) for a in rows), "forecast flags")
        prediction = dict(required=sum(a["required"] for a in rows),
                          budgetExhausted=sum(a["budgetExhausted"] for a in rows))
    return dict(verified, condition=case["condition"], prediction=prediction,
                **{k: count([], "abnormal match excluded") if k == "scoreInnings" else count([None], None)
                   for k in REQUIRED})


def audit_case(group, case, verified):
    if not verified["normal"]:
        row = abnormal_case(case, verified)
    else:
        summary = verified["summary"]
        case = dict(case, summary=summary)
        match, n = case["match"], group["teamCount"]
        boards = match["result"]["boardInnings"]
        if n == 3:
            for team in "ABC":
                need(sorted(b["hunterStations"][team] for b in boards if b["runner"] != team) ==
                     sorted(match["manifest"]["starts"]["hunters"]), "hunter balance")
        proof = dict(condition=case["condition"], matchHash=summary["matchHash"],
                     innings=case["innings"], boundaryChecks=verified["boundaryChecks"])
        checked = check_case(group, case, proof)
        times = measure(match, n)
        regions = check_regions(match, proof)
        independent = summarize(group, case)
        row = coverage(case["condition"], independent, proof["boundaryChecks"], checked, times, regions)
        row.update(metrics=independent["metrics"], matchHash=summary["matchHash"], counts=dict(checked),
                   timing=dict(times), regions=dict(regions), boundaries=proof["boundaryChecks"])
    boards = case["match"]["result"]["boardInnings"]
    events = [e for b in boards for e in b["events"]]
    row.update(elapsedMs=case["elapsedMs"], maxRssKiB=case["maxRssKiB"],
               movement=dict(Counter(e["position"]["mode"] for e in events if e["kind"] == "action")),
               stops=[b["events"][-1]["kind"] for b in boards],
               proposals=[(b.get("researchProposalTrace") or {}).get("internalStatus", "not-reached")
                          for b in boards])
    return row


class Run:
    def validate_mode(self, mode):
        need(mode in MODES and mode != "final", "final locked")

    def __init__(self, root, mode, metadata, *, initialize=False, source=None):
        self.validate_mode(mode)
        require_private(root, directory=True)
        self.root = root.resolve()
        need(not self.root.is_relative_to(ROOT), "external directory required")
        self.auditor = metadata["origin"]
        self.readonly = source is not None
        if self.readonly:
            need(not initialize and re.fullmatch("[0-9a-f]{40}", source), "read-only source")
            metadata = dict(metadata, origin=dict(self.auditor, commit=source))
        self.mode = mode
        self.development = mode in ("development", "safety")
        self.groups = {g["id"]: g for g in (expected_groups() if self.development else plan())}
        self.fixture = None
        if mode.startswith("fixture-"):
            # Compute exact artificial cases, never feed these group IDs to the engine.
            with tempfile.TemporaryDirectory() as tmp:
                self.fixture = AuditFixtures(Path(tmp), metadata["origin"], mode.removeprefix("fixture-"))
        need(metadata["contract"]["contractHash"] == CLOCK, "clock drift")
        self.header = dict(schema="phase5-b-private-run-v1", mode=mode, synthetic=bool(self.fixture),
                           metadata=metadata, schedule=digest(encode(self.groups)), **LOCK)
        self.binding = digest(encode(self.header))
        self.marker = self.root/"run.json"
        if initialize:
            need(not any(self.root.iterdir()), "nonempty directory")
            publish(self.marker, encode(self.header))
            sync(self.root)
        self.check()

    def check(self):
        require_private(self.root, directory=True)
        require_private(self.marker)
        need(self.marker.read_bytes() == encode(self.header), "run mismatch")

    def artificial(self, key):
        return encode(dict(binding=self.binding, fixture=json.loads(self.fixture.fixture(key))))

    def capture(self, key):
        return self.artificial(key) if self.fixture else bridge("capture", self.mode, key, self.binding)

    def save(self, key):
        self.check()
        need(not self.readonly and key in self.groups, "group or read-only")
        path = self.root/(key+".gz")
        claim = self.root/(key+".lock")
        need(not os.path.lexists(path), "already saved")
        claim.mkdir(mode=0o700)
        if os.path.lexists(path):
            claim.rmdir()
            raise ValueError("concurrent save")
        sync(self.root)
        # A failed or interrupted group retains its claim. No automatic retries.
        raw = self.capture(key)
        blob = gzip.compress(raw, mtime=0)
        publish(path, blob)
        require_private(path)
        sync(self.root)
        claim.rmdir()
        sync(self.root)
        return dict(id=key, bytes=len(blob), sha256=digest(blob), binding=self.binding)

    def read(self, entry):
        key = entry["id"]
        need(key in self.groups and not os.path.lexists(self.root/(key+".lock")), "group or claim")
        path = self.root/(key+".gz")
        require_private(path)
        blob = read_bound(path, entry["sha256"])
        need(entry == dict(id=key, bytes=len(blob), sha256=digest(blob), binding=self.binding), "receipt")
        raw = gzip.decompress(blob)
        if self.fixture:
            need(raw == self.artificial(key), "artificial case mismatch")
            return json.loads(raw)["fixture"]["body"]["cases"]
        packet = json.loads(raw)
        group = self.groups[key]
        need(encode(packet["group"]) == encode(group) and packet["origin"] == self.header["metadata"]["origin"],
             "source mismatch")
        verified = json.loads(bridge("verify", self.mode, key, self.binding, self.header["metadata"]["origin"]["commit"], raw=raw))
        return [audit_case(group, case, result) for case, result in zip(packet["cases"], verified, strict=True)]

    def read_all(self, entries):
        return {e["id"]: self.read(e) for e in entries}

    def report(self, index, expected):
        self.check()
        require_private(index)
        entries = [json.loads(line) for line in read_bound(index, expected).splitlines()]
        keys = {e["id"] for e in entries}
        need([e["id"] for e in entries] == [key for key in self.groups if key in keys], "index order")
        files = {"run.json", *(key+".gz" for key in keys)}

        def inventory():
            need({p.name for p in self.root.iterdir()} == files, "unlisted file, missing file or claim")

        inventory()
        checked = self.read_all(entries)
        result = evaluate(list(self.groups.values()), checked, development=self.development)
        self.check()
        inventory()
        read_bound(index, expected)
        for e in entries:
            path = self.root/(e["id"]+".gz")
            require_private(path)
            read_bound(path, e["sha256"])
        return dict(header=self.header, auditor=self.auditor, binding=self.binding, indexHash=expected,
                    hashes={e["id"]: e["sha256"] for e in entries}, cases=checked, **result, **LOCK)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode", choices=MODES)
    p.add_argument("root", type=Path)
    sub = p.add_subparsers(dest="command", required=True)
    sub.add_parser("init")
    sub.add_parser("save").add_argument("id")
    sub.add_parser("fixtures")
    for action in ("resume", "report"):
        cmd = sub.add_parser(action)
        cmd.add_argument("index", type=Path)
        cmd.add_argument("sha256")
        cmd.add_argument("--source")
    args = p.parse_args()
    need(args.mode != "final", "final locked")
    run = Run(args.root, args.mode, json.loads(bridge("contract")), initialize=args.command == "init",
              source=getattr(args, "source", None))
    if args.command == "init":
        output = run.header
    elif args.command == "save":
        output = run.save(args.id)
    elif args.command == "fixtures":
        need(run.fixture is not None, "fixtures only")
        for key in run.groups:
            print(encode(run.save(key)).decode(), flush=True)
        return
    elif args.command == "resume":
        require_private(args.index)
        output = json.loads(read_bound(args.index, args.sha256))
        run.read(output)
    else:
        output = run.report(args.index, args.sha256)
    print(encode(output).decode())


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        sys.exit("B run rejected; retain private evidence (" + type(error).__name__ + ")")
