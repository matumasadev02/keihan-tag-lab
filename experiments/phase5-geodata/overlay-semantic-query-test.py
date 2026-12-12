import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("overlay",Path(__file__).with_name("overlay-semantic-query.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class OverlayTest(unittest.TestCase):
    def test_compare(self):
        tags={"historic":"castle"}
        a=("n",1,tags,{"lon":135,"lat":35})
        b=("w",1,tags,{"bbox":[135,35,136,36]})
        q=dict(queryId="q",snapshotId="s",scope="all",limit=1,filters={"tag":{"key":"historic","value":"castle"}})
        result=m.compare(lambda:iter([a]),[b],{},{},{},q)
        self.assertEqual(result["addedMatches"],1)
        self.assertEqual(result["expanded"]["totalMatches"],2)
        self.assertTrue(result["expanded"]["resultTruncated"])
        row=result["overlayOnly"]["results"][0]
        self.assertEqual(row["candidateSource"],"fixed-area-overlay")
        self.assertEqual(row["routeStatus"],"unknown-connection")
        self.assertFalse(row["missionEligible"])
        with self.assertRaises(ValueError):
            m.compare(lambda:iter([b]),[b],{},{},{},q)
if __name__=="__main__":
    unittest.main()
