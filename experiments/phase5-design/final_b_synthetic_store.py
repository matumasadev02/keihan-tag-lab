"""Synthetic storage rehearsal only. No match input or execution callback."""
import hashlib
import json
import os
import tempfile
from pathlib import Path

from audit_b_development_evidence import CONDITIONS, PROFILES, PROTOCOL, need


def plan():
    # Independent enumeration of phase5-b-pilot.mjs, metadata only.
    for p, profile in enumerate(PROFILES):
        for teams, orders in ((2, ["AB", "BA"]), (3, ["ABC", "BCA", "CAB"])):
            for i in range(128):
                seed = 200000+i
                k = (i+2*p+teams) % (3*len(orders))
                yield dict(id=f"reserved-{profile}-{teams}-{seed}", split="reserved",
                           seed=seed, profile=profile, teamCount=teams, conditions=CONDITIONS,
                           controls=dict(allocation="fixed" if teams == 2 else "cycle-forward",
                                         rngOrder=orders[k % len(orders)],
                                         phaseOffset=120*(k//len(orders))))


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def publish(path, raw):
    # Same-directory hard link makes publication atomic and refuses replacement.
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        tmp = Path(stream.name)
        try:
            stream.write(raw)
            stream.flush()
            os.fsync(stream.fileno())
            os.link(tmp, path)
        finally:
            tmp.unlink()
    need(path.read_bytes() == raw, "readback mismatch")


class SyntheticStore:
    def __init__(self, directory, origin, abnormal=()):
        self.root = Path(directory)
        self.groups = {g["id"]: g for g in plan()}
        need(len(self.groups) == 1024 and set(abnormal) <= self.groups.keys(), "plan")
        need(origin.get("protocolHash") == PROTOCOL and all(
            isinstance(origin.get(k), str) and origin[k] for k in ("commit", "node", "platform", "arch")),
            "origin")
        self.marker = encode(dict(schema="phase5-final-b-synthetic-v1", origin=origin,
                                  synthetic=True, finalLocked=True, authorization=False,
                                  planHash=digest(encode(self.groups)), abnormal=sorted(set(abnormal))))
        self.root.mkdir(parents=True, exist_ok=True)
        self.path = self.root/"SYNTHETIC.marker"
        if not self.path.exists():
            need(not any(self.root.iterdir()), "unmarked directory")
            publish(self.path, self.marker)
        self.check()

    def check(self):
        need(not self.path.is_symlink() and self.path.read_bytes() == self.marker, "origin or plan drift")

    def fixture(self, key):
        meta = json.loads(self.marker)
        group = self.groups[key]
        cases = []
        for j, condition in enumerate(group["conditions"]):
            normal = not (j == 0 and key in meta["abnormal"])
            cases.append(dict(condition=condition, normal=normal,
                              metrics={"fixture": j+1} if normal else None))
        body = dict(**meta, group=group, cases=cases)
        return encode(dict(body=body, sha256=digest(encode(body))))

    def save(self, key):
        self.check()
        need(key in self.groups, "unknown group")
        path = self.root/(key+".json")
        lock = path.with_suffix(".lock")
        lock.mkdir()
        try:
            raw = self.fixture(key)
            if not path.exists() and not path.is_symlink():
                publish(path, raw)
            need(not path.is_symlink() and path.read_bytes() == raw, "fixture mismatch")
            return digest(raw)
        finally:
            lock.rmdir()

    def inspect(self):
        # Quiescent directory only. Incomplete writes require explicit inspection.
        self.check()
        remaining = set(self.groups)
        hashes = {}
        abnormal = []
        for path in self.root.iterdir():
            if path == self.path:
                continue
            key = path.stem
            need(path.suffix == ".json" and key in remaining and not path.is_symlink()
                 and path.is_file(), "unexpected or unfinished file")
            raw = path.read_bytes()
            need(raw == self.fixture(key), "fixture mismatch")
            hashes[key] = digest(raw)
            if any(not c["normal"] for c in json.loads(raw)["body"]["cases"]):
                abnormal.append(key)
            remaining.remove(key)
        return dict(synthetic=True, finalLocked=True, authorization=False, hashes=hashes,
                    missing=sorted(remaining), abnormal=sorted(abnormal), matches=4*len(hashes))
