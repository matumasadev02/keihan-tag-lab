import importlib.util
from pathlib import Path
import sqlite3
import unittest
spec=importlib.util.spec_from_file_location("audit",Path(__file__).with_name("station-relation-audit.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class AuditTest(unittest.TestCase):
    def test_exact_member_is_only_hint(self):
        db=sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript("""CREATE TABLE relation(id INTEGER PRIMARY KEY,tags_json TEXT);
        CREATE TABLE relation_member(member_id,relation_id,ordinal,role,member_kind);
        INSERT INTO relation VALUES(10,'{"public_transport":"stop_area"}'),(11,'{"type":"route"}');
        INSERT INTO relation_member VALUES(1,10,0,'entrance','n'),(1,11,0,'','n'),(2,10,1,'entrance','w');""")
        c=dict(entranceNodeId=1,missionEligible=False,stationAssociation="proximity-hint")
        stations=[dict(id="a"),dict(id="b")]
        ledger=[dict(stationId="a",missionEligible=False,candidates=[c]),dict(stationId="b",missionEligible=False,candidates=[])]
        rows,counts=m.inspect(db,stations,ledger)
        self.assertEqual(counts["stationsWithRelationHints"],1)
        self.assertEqual(rows[0]["relationHints"][0]["relationOsmId"],10)
        self.assertEqual(rows[0]["researchConnectedCount"],0)
        self.assertEqual(rows[0]["stationMatchStatus"],"unknown")
        self.assertEqual(rows[1]["connectionStatus"],"unknown")
        with self.assertRaises(ValueError):
            m.inspect(db,stations,ledger[:-1])
if __name__=="__main__":
    unittest.main()
