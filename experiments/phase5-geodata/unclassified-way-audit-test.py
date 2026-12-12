import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("audit",Path(__file__).with_name("unclassified-way-audit.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class AuditTest(unittest.TestCase):
    def test_conservative_compare(self):
        refs=[1,2,3,1]
        pos={1:(0,0,1),2:(1,0,1),3:(1,1,1)}
        t={"tourism":"artwork","area":"yes"}
        self.assertEqual(m.classify(t,refs,pos),"explicit-area-poi-hint")
        self.assertEqual(m.classify({"tourism":"artwork"},refs,pos),"closed-poi-without-explicit-area")
        self.assertEqual(m.classify(dict(t,highway="path"),refs,pos),"line-or-area-exclusion")
        self.assertEqual(m.classify(t,[1,2,1],pos),"geometry-or-boundary-unconfirmed")
        self.assertEqual(m.classify(t,refs,{1:pos[1]}),"geometry-or-boundary-unconfirmed")
    def test_targets(self):
        p=dict(kind="w",osmId=3,status="semantics-not-supported")
        self.assertEqual(m.targets([dict(endpointReasons=[p,p],missionEligible=False)]),[3])
        with self.assertRaises(ValueError):
            m.targets([dict(endpointReasons=[dict(p,kind="r")],missionEligible=False)])
if __name__=="__main__":
    unittest.main()
