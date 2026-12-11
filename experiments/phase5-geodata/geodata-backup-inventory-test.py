import importlib.util
from pathlib import Path
import tempfile
import unittest
spec=importlib.util.spec_from_file_location("backup",Path(__file__).with_name("geodata-backup-inventory.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class BackupTest(unittest.TestCase):
    def test_inventory(self):
        with tempfile.TemporaryDirectory() as a,tempfile.TemporaryDirectory() as b:
            a,b=Path(a),Path(b)
            for root in (a,b):
                (root/"sub").mkdir()
                (root/"sub"/"a").write_bytes(b"abc")
            expected=m.inventory(a)
            m.verify(expected,m.inventory(b))
            (b/"sub"/"a").write_bytes(b"abd")
            with self.assertRaises(ValueError):m.verify(expected,m.inventory(b))
            (a/"x-wal").touch()
            with self.assertRaises(ValueError):m.inventory(a)
            (a/"x-wal").unlink()
            (a/"link").symlink_to(b/"sub")
            with self.assertRaises(ValueError):m.inventory(a)
    def test_pending(self):
        with tempfile.TemporaryDirectory() as d:
            (Path(d)/".pending-abc").mkdir()
            with self.assertRaises(ValueError):m.inventory(Path(d))

if __name__=="__main__":unittest.main()
