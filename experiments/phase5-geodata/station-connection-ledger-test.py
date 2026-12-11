import importlib.util
from pathlib import Path
import sqlite3
import unittest
spec=importlib.util.spec_from_file_location("ledger",Path(__file__).with_name("station-connection-ledger.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class LedgerTest(unittest.TestCase):
    def test_proximity_is_not_connection(self):
        with sqlite3.connect(":memory:") as db:
            db.execute("CREATE TABLE vertex(node_id INTEGER PRIMARY KEY)")
            db.execute("INSERT INTO vertex VALUES (1)")
            s=[{"id":"a"},{"id":"b"}]
            c=[dict(variant="B2",nodeId=1,stationCandidates=["a"],railway="subway_entrance",status="adjacent-graph-contact-hint",missionEligible=False)]
            rows=m.build(s,c,{"B2":db})
            self.assertEqual(len(rows),2)
            self.assertEqual(rows[0]["connectionStatus"],"proximity-hint")
            self.assertTrue(rows[0]["candidates"][0]["graphVertexPresent"])
            self.assertEqual(rows[0]["researchConnectedCount"],0)
            self.assertEqual(rows[1]["connectionStatus"],"unknown")
            for bad in (c+c,[dict(c[0],stationCandidates=["c"])],[dict(c[0],missionEligible=True)]):
                with self.assertRaises(ValueError):
                    m.build(s,bad,{"B2":db})

if __name__=="__main__":
    unittest.main()
