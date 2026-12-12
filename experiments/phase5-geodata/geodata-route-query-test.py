import importlib.util
from pathlib import Path
import sqlite3
import unittest
spec=importlib.util.spec_from_file_location("rq",Path(__file__).with_name("geodata-route-query.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class RouteQueryTest(unittest.TestCase):
    def test_assumption_and_bounds(self):
        db=sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript("CREATE TABLE vertex(node_id INTEGER PRIMARY KEY); INSERT INTO vertex VALUES(1),(2); CREATE TABLE edge(u,v,way_id,ordinal,distance_m); INSERT INTO edge VALUES(1,2,5,0,10);")
        row=dict(osmType="node",osmId=2,geometry={"lon":1,"lat":2},missionEligible=False)
        rt=dict(variant="B3",startPolicy="adjacent-hint-research-only",maxDistanceM=100,maxVisitedVertices=50)
        self.assertEqual(m.attach(db,row,None,rt,set(),set(),set())["routeStatus"],"unknown-connection")
        s=dict(startNodeId=1,stationOwnership="unknown")
        a=m.attach(db,row,s,rt,set(),set(),set())
        self.assertEqual(a["distanceM"],10)
        self.assertFalse(a["missionEligible"])
        self.assertEqual(a["stationConnectionStatus"],"unknown")
        self.assertEqual(m.attach(db,row,s,dict(rt,maxDistanceM=1),set(),set(),set())["routeStatus"],"bound-exceeded")
        self.assertEqual(m.attach(db,row,s,rt,set(),set(),{9})["routeStatus"],"restriction-unsupported")
        self.assertIsNone(m.attach(db,dict(row,osmType="way"),s,rt,set(),set(),set())["distanceM"])
        q=dict(queryId="q",snapshotId="s",scope={"stationIds":["a"],"radiusM":100},limit=20,filters={"tag":{"key":"tourism","value":"artwork"}},route=rt)
        m.validate(q,{"a":{}})
        with self.assertRaises(ValueError):
            m.validate(dict(q,limit=21),{"a":{}})
if __name__=="__main__":
    unittest.main()
