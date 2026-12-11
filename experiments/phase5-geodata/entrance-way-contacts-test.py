import importlib.util
from pathlib import Path
import sqlite3
import unittest

spec=importlib.util.spec_from_file_location("entrance",Path(__file__).with_name("entrance-way-contacts.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class EntranceTest(unittest.TestCase):
    def test_contacts_not_edges(self):
        src,g=sqlite3.connect(":memory:"),sqlite3.connect(":memory:")
        try:
            m.stage.init_db(src)
            m.stage.ingest(src,[
                "n1 T x135.5 y34.9","n2 T x135.501 y34.9",
                "n3 Trailway=train_station_entrance x135.502 y34.9",
                "n4 Trailway=subway_entrance,access=private x135.503 y34.9",
                "n5 Trailway=subway_entrance x135.504 y34.9",
                "w10 Thighway=footway Nn1,n2,n3","w11 Thighway=footway Nn2,n4"
            ],(135,34,136,36))
            m.foot.build(src,g)
            rows,metrics=m.inspect(src,{"B2":g},[dict(stationId="s",railwayTaggedNodesWithin500m=[dict(nodeId=i) for i in (3,4,5)])])
            self.assertEqual([x["status"] for x in rows],["adjacent-graph-contact-hint","other-node-exclusion","no-highway-way"])
            self.assertEqual(metrics["B2"]["stationCandidatesWithContactHint"],1)
            self.assertEqual(g.execute("SELECT count(*) FROM edge").fetchone()[0],1)
            self.assertFalse(any(x["missionEligible"] for x in rows))
        finally:
            src.close()
            g.close()

if __name__=="__main__":
    unittest.main()
