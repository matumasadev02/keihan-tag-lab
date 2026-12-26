import tempfile
import unittest
from pathlib import Path

from audit_private_decisions import check_history, digest, verify


class PrivateDecisions(unittest.TestCase):
    def test_permissions_and_changed_index(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            index = root/"index.json"
            index.write_bytes(b"[]")
            index.chmod(0o600)
            args = (root, root, index)
            with self.assertRaisesRegex(ValueError, "digest"):
                verify(*args, "a"*64, "b"*40)
            index.chmod(0o644)
            with self.assertRaisesRegex(ValueError, "private"):
                verify(*args, digest(index.read_bytes()), "b"*40)

    def test_only_received_notices(self):
        log = dict(team="B", at=4, hunterPrefix=0, regionPrefix=0, objective=None,
                   input=dict(version="phase4-step1-v1", teamId="B", at=4, role="hunter",
                              ownPosition={}, publishedLocations=[], actionHints=[],
                              mainNotices=[], regionNotices=[]))
        board = dict(runner="A", regionNotices=[], hunterNotices=[],
                     mainNotices=[dict(tick=5, recipients=["B"]), dict(tick=3, recipients=["C"])])
        config = dict(regionConfig=dict(regions={}))
        check_history(log, board, config, False)
        for bad in (dict(tick=5), dict(tick=3)):
            log["input"]["mainNotices"] = [bad]
            with self.assertRaisesRegex(ValueError, "public view"):
                check_history(log, board, config, False)
