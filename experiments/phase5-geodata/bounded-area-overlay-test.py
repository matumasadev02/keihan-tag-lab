import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("overlay",Path(__file__).with_name("bounded-area-overlay.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class OverlayTest(unittest.TestCase):
    def test_tag_rules(self):
        self.assertEqual(m.rule({"historic":"castle"})[0],"allowed-tag-trial")
        self.assertEqual(m.rule({"historic":"castle","highway":"path"})[0],"not-unknown-area-semantics")
        self.assertEqual(m.rule({"historic":"castle","amenity":"school"})[0],"excluded-sensitive-or-access-tag")
        self.assertEqual(m.rule({"historic":"castle","access":"private"})[0],"excluded-sensitive-or-access-tag")
        self.assertEqual(m.rule({"tourism":"attraction"})[0],"outside-allowlist")
if __name__=="__main__":
    unittest.main()
