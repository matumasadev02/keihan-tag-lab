import importlib.util
from pathlib import Path
import sqlite3
import unittest
spec=importlib.util.spec_from_file_location("probes",Path(__file__).with_name("b3e-station-poi-probes.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class ProbesTest(unittest.TestCase):
    def test_goals_and_roundtrip(self):
        db=sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript("""CREATE TABLE vertex(node_id INTEGER PRIMARY KEY);
        INSERT INTO vertex VALUES(1),(2),(3);
        CREATE TABLE edge(u,v,way_id,ordinal,distance_m);
        INSERT INTO edge VALUES(1,2,9,0,42);""")
        rows=[("n",1,{},{}),("n",3,{"amenity":"school"},{}),("n",4,{},{}),("n",2,{"historic":"memorial"},{})]
        g=m.goals(db,rows,{1})
        self.assertEqual([x["osmId"] for x in g],[2])
        a=m.pair(db,1,2,set(),set(),set())
        self.assertTrue(a["roundTripResearchPath"])
        self.assertEqual(a["outbound"]["distanceM"],42)
        self.assertEqual(a["returnRoute"]["distanceM"],42)
        self.assertFalse(a["missionEligible"])
        self.assertFalse(m.pair(db,1,2,{9},set(),set())["roundTripResearchPath"])
        self.assertFalse(m.pair(db,1,2,set(),set(),{10})["roundTripResearchPath"])
    def test_start_selection_rejects_empty(self):
        with self.assertRaises(ValueError):
            m.select_starts({"stations":[]})
if __name__=="__main__":
    unittest.main()
