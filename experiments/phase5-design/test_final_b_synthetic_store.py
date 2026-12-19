import tempfile
import unittest
from pathlib import Path

from final_b_synthetic_store import PROTOCOL, SyntheticStore, plan


class Rehearsal(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.origin = dict(protocolHash=PROTOCOL, commit="fixture", node="fixture",
                           platform="fixture", arch="fixture")
        self.keys = [g["id"] for g in plan()]

    def test_resume(self):
        bad = self.keys[:1]
        store = SyntheticStore(self.root, self.origin, bad)
        for key in self.keys[:100]:
            store.save(key)
        restored = SyntheticStore(self.root, self.origin, bad)
        partial = restored.inspect()
        self.assertEqual(len(partial["missing"]), 924)
        self.assertEqual(partial["abnormal"], bad)
        self.assertEqual(restored.save(bad[0]), partial["hashes"][bad[0]])
        for key in partial["missing"]:
            restored.save(key)
        result = restored.inspect()
        self.assertEqual(result["matches"], 4096)
        self.assertEqual(result["missing"], [])
        self.assertEqual(result["abnormal"], bad)
        self.assertFalse(result["authorization"])
        self.assertTrue(result["finalLocked"])

    def test_exclusion_and_integrity(self):
        store = SyntheticStore(self.root, self.origin)
        key = self.keys[0]
        with self.assertRaises(ValueError):
            store.save("../unknown")
        lock = self.root/(key+".lock")
        lock.mkdir()
        with self.assertRaises(FileExistsError):
            store.save(key)
        with self.assertRaises(ValueError):
            store.inspect()
        lock.rmdir()
        store.save(key)
        with self.assertRaises(ValueError):
            SyntheticStore(self.root, dict(self.origin, commit="other"))
        path = self.root/(key+".json")
        path.write_bytes(b"corrupt")
        for operation in (store.inspect, lambda: store.save(key)):
            with self.assertRaises(ValueError):
                operation()
        self.assertEqual(path.read_bytes(), b"corrupt")
