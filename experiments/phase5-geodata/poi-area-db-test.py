import importlib.util
from pathlib import Path
import sqlite3
import unittest

spec=importlib.util.spec_from_file_location("area",Path(__file__).with_name("poi-area-db.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class AreaTest(unittest.TestCase):
    def test_semantic(self):
        self.assertEqual(m.semantic("w",{"leisure":"park","area":"no"}),"explicit-no")
        self.assertEqual(m.semantic("w",{"leisure":"park","highway":"footway"}),"mixed-linear-tags-unsupported")
        self.assertEqual(m.semantic("w",{"leisure":"park"}),"implicit-area-trial")
        self.assertEqual(m.semantic("w",{"amenity":"bench"}),"unknown-area-semantics")
        self.assertEqual(m.semantic("w",{"area":"yes"}),"explicit-yes")
        self.assertEqual(m.semantic("w",{"area":"maybe"}),"unsupported-area-tag")
        self.assertEqual(m.semantic("r",{"type":"multipolygon"}),"multipolygon-trial")
    def test_build_and_lookup(self):
        src=sqlite3.connect(":memory:")
        dst=sqlite3.connect(":memory:")
        try:
            m.stage.init_db(src)
            m.stage.ingest(src,[
                "n1 T x135.5 y34.9","n2 T x135.6 y34.9","n3 T x135.6 y35","n4 T x135.5 y35",
                "n5 T x135.52 y34.92","n6 T x135.53 y34.92","n7 T x135.53 y34.93","n8 T x135.52 y34.93",
                "w10 Tleisure=park Nn1,n2,n3,n4,n1",
                "w11 Tamenity=parking,area=no Nn1,n2,n3,n4,n1",
                "w12 Tamenity=bench Nn1,n2,n3,n4,n1",
                "w13 Tleisure=park Nn1,n2",
                "w14 T Nn5,n6,n7,n8,n5",
                "r20 Ttype=multipolygon,leisure=park Mw10@outer,w14@inner",
                "r21 Ttype=site,tourism=attraction Mn1@"
            ],(135,34,136,36))
            report=m.build(src,dst,(1350000000,1360000000,340000000,360000000))
            self.assertEqual(report["exportStatusCounts"]["w"],{"candidate-stored":1,"semantics-not-supported":2,"geometry-not-supported":1})
            self.assertEqual(report["exportStatusCounts"]["r"],{"candidate-stored":1,"geometry-not-supported":1})
            self.assertEqual(report["bboxBoundaryCounts"],{"bbox-contained":2})
            self.assertEqual(m.lookup(dst,1355000000,1355000000,349000000,349000000),[("r",20),("w",10)])
            self.assertEqual(m.lookup(dst,1357000000,1357000000,349000000,349000000),[])
            self.assertEqual(dst.execute("SELECT count(*) FROM classification WHERE mission_eligible!=0").fetchone()[0],0)
            status,polygons=m.geometry(src,"r",20,"multipolygon")
            self.assertEqual(status,"simple-planar-area-candidate")
            self.assertEqual(len(polygons[0]["inner"]),1)
            self.assertEqual(dst.execute("PRAGMA foreign_key_check").fetchall(),[])
        finally:
            src.close()
            dst.close()
if __name__=="__main__":
    unittest.main()
