import importlib.util
from pathlib import Path
import sqlite3
import unittest

spec=importlib.util.spec_from_file_location("entrance_variant",Path(__file__).with_name("foot-entrance-variants.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class EntranceVariantTest(unittest.TestCase):
    def test_predicate(self):
        p=m.predicate({1,2,3})
        self.assertTrue(p(1,{"railway":"subway_entrance"}))
        self.assertFalse(p(2,{"railway":"subway_entrance","access":"private"}))
        self.assertFalse(p(3,{"railway":"station"}))
        self.assertFalse(p(4,{"railway":"train_station_entrance"}))
        self.assertTrue(p(5,{}))
    def test_preserved_edges(self):
        src,old,new=(sqlite3.connect(":memory:") for _ in range(3))
        try:
            m.stage.init_db(src)
            m.stage.ingest(src,[
                "n1 T x135.5 y34.9","n2 T x135.501 y34.9",
                "n3 Trailway=train_station_entrance x135.502 y34.9",
                "n4 Trailway=subway_entrance,access=private x135.503 y34.9",
                "n5 Trailway=subway_entrance x135.504 y34.9",
                "w10 Thighway=footway Nn1,n2,n3,n4","w11 Thighway=footway Nn2,n5"
            ],(135,34,136,36))
            m.foot.build(src,old)
            result=m.build(src,new,old,"B2",{3,4},[dict(id="s",lng=135.5,lat=34.9)])
            self.assertEqual(result["addedEdges"],1)
            self.assertEqual(result["admittedCandidateNodes"],1)
            self.assertEqual(new.execute("SELECT node_id FROM vertex ORDER BY node_id").fetchall(),[(1,),(2,),(3,)])
            new.execute("UPDATE edge SET distance_m=1 WHERE way_id=10 AND ordinal=0")
            with self.assertRaises(ValueError):m.check_subset(old,new,{3,4})
        finally:
            src.close();old.close();new.close()

if __name__=="__main__":unittest.main()
