import tempfile
import unittest
from pathlib import Path

from final_b_pipeline import CLOCK, Run, digest, encode, publish
from final_b_synthetic_store import PROTOCOL


class ReceiptTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)/"store"
        self.root.mkdir(mode=0o700)
        self.meta = dict(contract=dict(contractHash=CLOCK), origin=dict(
            commit="a"*40, protocolHash=PROTOCOL, platform="linux", arch="x64", node="v22.14.0"))
        self.run = Run(self.root, "fixture-normal", self.meta, initialize=True)
        self.key = next(iter(self.run.groups))
        self.row = self.run.save(self.key)
        self.path = self.root/(self.key+".gz")

    def test_lock_and_mode(self):
        for mode in ("final", "development", "fixture-gap", "unlock"):
            with self.assertRaises(ValueError):
                Run(self.root, mode, self.meta)
        with self.assertRaises(ValueError):
            self.run.save(self.key)
        self.assertEqual(len(self.run.read(self.row)), 4)
        frozen = Run(self.root, "fixture-normal", self.meta, source="a"*40)
        self.assertEqual(frozen.read(self.row), self.run.read(self.row))
        with self.assertRaises(ValueError):
            frozen.save(list(frozen.groups)[1])
        with self.assertRaises(ValueError):
            self.run.read(dict(self.row, binding="0"*64))
        with self.assertRaises(ValueError):
            self.run.read(dict(self.row, sha256="0"*64))

    def test_inventory(self):
        index = self.root.parent/"receipt"
        raw = encode(self.row)+b"\n"
        publish(index, raw)
        report = self.run.report(index, digest(raw))
        self.assertEqual(len(report["missing"]), 1023)
        self.assertIsNone(report["statistics"]["thresholds"])
        self.assertEqual(len(report["statistics"]["sensitivity"]), 4)
        for invalid in (raw*2, b"", encode(dict(self.row, id="bad"))):
            index.write_bytes(invalid)
            with self.assertRaises(ValueError):
                self.run.report(index, digest(invalid))
        index.write_bytes(raw)
        (self.root/"interrupted.lock").mkdir()
        with self.assertRaises(ValueError):
            self.run.report(index, digest(raw))

    def test_corrupt_or_insecure(self):
        self.path.chmod(0o644)
        with self.assertRaises(ValueError):
            self.run.read(self.row)
        self.path.chmod(0o600)
        self.path.write_bytes(b"bad")
        with self.assertRaises(ValueError):
            self.run.read(self.row)
