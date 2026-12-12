import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("evidence",Path(__file__).with_name("station-operator-evidence.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class EvidenceTest(unittest.TestCase):
    def test_operator_and_role(self):
        s=dict(name="京阪六地蔵",company="keihan")
        t=dict(name="六地蔵",operator="京都市交通局")
        self.assertEqual(m.classify(s,t,"entrance",{"entrance":"yes"})["identityStatus"],"operator-mismatch")
        t["operator"]="京阪電気鉄道"
        a=m.classify(s,t,"",{"entrance":"yes"})
        self.assertEqual(a["identityStatus"],"name-operator-hint")
        self.assertEqual(a["ownershipStatus"],"unverified-member-role")
        self.assertFalse(a["missionEligible"])
        self.assertEqual(m.classify(s,dict(t,operator="京阪電気鉄道;京都市交通局"),"entrance",{"entrance":"yes"})["identityStatus"],"shared-operator-hint")
        self.assertEqual(m.classify(s,dict(t,name="宇治"),"",{})["identityStatus"],"name-mismatch")
if __name__=="__main__":
    unittest.main()
