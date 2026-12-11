import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("audit",Path(__file__).with_name("restriction-audit.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class AuditTest(unittest.TestCase):
    def test_subset(self):
        expected=[dict(id=5,restriction="no_left_turn",missing=[dict(kind="w",id=3,role="from")]),
                  dict(id=6,restriction="no_u_turn",missing=[])]
        lines=["n1 T x135.5 y34.9","w3 Thighway=residential Nn1,n9",
               "r5 Ttype=restriction,restriction=no_left_turn Mw3@from,n1@via,w4@to"]
        result=m.audit(lines,expected)
        row=result["rows"][0]
        self.assertTrue(row["restrictionMatches"])
        self.assertTrue(row["expectedMissingMembers"][0]["present"])
        self.assertTrue(row["expectedMissingMembers"][0]["membershipMatches"])
        self.assertEqual(row["expectedMissingMembers"][0]["missingWayNodes"],[9])
        self.assertEqual(row["directMissing"],[dict(kind="w",id=4,role="to")])
        self.assertEqual(row["walkingApplicability"],"unverified")
        self.assertEqual(result["missingWayNodeOccurrences"],1)
        self.assertEqual(result["rows"][1]["status"],"root-not-found-in-subset")
        with self.assertRaises(ValueError):
            m.audit(lines+lines[:1],expected)

if __name__=="__main__":
    unittest.main()
