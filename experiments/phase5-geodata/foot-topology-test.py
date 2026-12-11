import importlib.util
from pathlib import Path
import sqlite3
import unittest

spec=importlib.util.spec_from_file_location("foot",Path(__file__).with_name("foot-topology.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class FootTest(unittest.TestCase):
    def test_way_class(self):
        self.assertEqual(m.way_class({"highway":"footway","foot":"yes"}),"explicit-foot-trial")
        self.assertEqual(m.way_class({"highway":"residential"}),"default-foot-trial")
        self.assertEqual(m.way_class({"highway":"motorway","foot":"yes"}),"highway-outside-trial")
        self.assertEqual(m.way_class({"highway":"path","access":"private"}),"access-unknown-or-restricted")
        self.assertEqual(m.way_class({"highway":"path","foot:conditional":"no @ (Mo)"}),"direction-or-condition-unsupported")
        self.assertEqual(m.way_class({"highway":"path","oneway":"yes"}),"direction-or-condition-unsupported")
        self.assertEqual(m.way_class({"highway":"path","layer":"1"}),"structure-or-area-unsupported")
        self.assertEqual(m.way_class({"highway":"pedestrian","area":"yes"}),"structure-or-area-unsupported")
    def test_topology(self):
        src,dst=sqlite3.connect(":memory:"),sqlite3.connect(":memory:")
        try:
            m.stage.init_db(src)
            m.stage.ingest(src,[
                "n1 T x135.5 y34.9","n2 T x135.6 y34.9","n3 T x135.6 y35",
                "n4 Tbarrier=gate x135.7 y35","n5 T x135.8 y35","n6 T x136.1 y35",
                "n7 T x135.5 y34.9","n8 T x135.6 y35",
                "w10 Thighway=footway Nn1,n2,n3,n4,n5,n6",
                "w11 Thighway=path Nn7,n8",
                "w12 Thighway=footway,access=private Nn1,n5",
                "w13 Thighway=footway Nn1,n7",
                "w14 Thighway=footway Nn1,n99",
                "w15 Thighway=footway,bridge=yes Nn2,n5",
                "r20 Ttype=restriction Mw10@from,w11@to,n2@via"
            ],(135,34,136,36))
            report=m.build(src,dst)
            self.assertEqual(report["vertices"],5)
            self.assertEqual(report["components"],2)
            self.assertEqual(report["largestComponentVertices"],3)
            self.assertEqual(report["segmentStatusCounts"],{"candidate-stored":3,
                "node-restriction-or-structure":2,"boundary-endpoint-outside":1,
                "zero-or-invalid-distance":1,"missing-node":1})
            self.assertEqual(report["stagedRestrictionRelations"],1)
            self.assertEqual(dst.execute("SELECT u,v FROM edge ORDER BY way_id,ordinal").fetchall(),[(1,2),(2,3),(7,8)])
            self.assertEqual(dst.execute("PRAGMA foreign_key_check").fetchall(),[])
            self.assertTrue(all(x[0]>0 and x[1]==0 for x in dst.execute("SELECT distance_m,mission_eligible FROM edge")))
        finally:
            src.close()
            dst.close()
if __name__=="__main__":unittest.main()
