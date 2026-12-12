import importlib.util
from pathlib import Path
import sqlite3
import unittest
spec=importlib.util.spec_from_file_location("probes",Path(__file__).with_name("foot-fixed-route-probes.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class ProbesTest(unittest.TestCase):
    def test_exact_contact_and_fail_closed(self):
        db=sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript("CREATE TABLE vertex(node_id INTEGER PRIMARY KEY); INSERT INTO vertex VALUES(2),(3); CREATE TABLE edge(u,v,way_id,ordinal,distance_m); INSERT INTO edge VALUES(2,3,5,0,10);")
        c=[dict(variant="B2",stationCandidates=["a"],status="adjacent-graph-contact-hint",nodeId=1,wayContacts=[dict(wayStatus="default-foot-trial",wayId=5,ordinal=0,adjacentNodeIds=[2],adjacentGraphNodeIds=[2])])]
        self.assertEqual(m.start_hint(db,c,"B2","a")["startNodeId"],2)
        self.assertIsNone(m.start_hint(db,c,"B2","b"))
        old=m.geo.near_points
        try:
            m.geo.near_points=lambda *a:iter([("n",99,{},{}),("n",2,{},{}),("n",3,{},{"lon":1,"lat":2})])
            station=dict(id="a",lng=1,lat=2)
            result=m.probe(db,None,c,"B2",station,set(),set(),set())
            self.assertEqual(result["goals"][0]["route"]["status"],"research-path-found")
            self.assertFalse(result["missionEligible"])
            self.assertEqual(m.probe(db,None,c,"B2",station,set(),set(),{7})["goals"][0]["route"]["status"],"nested-restriction-unsupported")
        finally:
            m.geo.near_points=old
        c[0]["wayContacts"][0]["adjacentGraphNodeIds"]=[99]
        with self.assertRaises(ValueError):
            m.start_hint(db,c,"B2","a")

if __name__=="__main__":
    unittest.main()
