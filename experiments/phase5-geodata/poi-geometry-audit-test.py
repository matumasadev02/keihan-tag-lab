import importlib.util
from pathlib import Path
import sqlite3
import unittest

spec=importlib.util.spec_from_file_location("geometry",Path(__file__).with_name("poi-geometry-audit.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class GeometryTest(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(":memory:")
        m.stage.init_db(self.db)
        m.stage.ingest(self.db,[
            "n1 T x135.5 y34.9","n2 T x135.6 y34.9","n3 T x135.6 y35",
            "n4 T x135.5 y35","n5 T x135.55 y34.95",
            "w10 Tamenity=parking Nn1,n2,n3,n4,n1",
            "w11 Tleisure=park Nn1,n2,n3",
            "w12 T Nn1,n4,n3",
            "w13 Ttourism=artwork Nn1,n2,n1",
            "w14 Tamenity=bench Nn1,n99",
            "w15 T Nn1,n1",
            "r20 Ttype=multipolygon,leisure=park Mw11@outer,w12@outer",
            "r21 Ttype=multipolygon Mw10@outer",
            "r22 Ttype=multipolygon Mw11@outer",
            "r23 Ttype=multipolygon Mw99@outer",
            "r24 Ttype=multipolygon Mr20@outer",
            "r25 Ttype=multipolygon Mw10@",
            "r26 Ttype=multipolygon Mw10@outer,w10@inner",
            "r27 Ttype=multipolygon Mw10@inner",
            "r28 Ttype=site,tourism=attraction Mn1@"
        ],(135,34,136,36))
    def tearDown(self):
        self.db.close()
    def test_way_statuses(self):
        expected={10:"closed-ring-structural",11:"open",13:"closed-degenerate-or-repeated",
                  14:"missing-node",15:"repeated-adjacent-node",99:"missing-way"}
        for oid,status in expected.items():
            with self.subTest(oid=oid):
                self.assertEqual(m.way_refs(self.db,oid)[0],status)
    def test_relation_statuses(self):
        expected={20:("rings-structural",1,0),21:("rings-structural",1,0),
                  22:("outer-unclosed-or-branching",0,0),23:("member-missing-way",0,0),
                  24:("unsupported-member-or-role",0,0),25:("unsupported-member-or-role",0,0),
                  26:("duplicate-member",0,0),27:("no-outer",0,0)}
        for oid,value in expected.items():
            with self.subTest(oid=oid):
                self.assertEqual(m.relation_status(self.db,oid,"multipolygon"),value)
        self.assertEqual(m.relation_status(self.db,28,"site")[0],"unsupported-relation-type")
    def test_assembly(self):
        self.assertEqual(m.assemble([[1,2],[3,2],[3,1]]),("rings-structural",1))
        self.assertEqual(m.assemble([[1,2,3,1],[1,4,5,1]])[0],"degenerate-or-shared-node")
        self.assertEqual(m.assemble([[1,2],[2,3],[2,4]])[0],"unclosed-or-branching")
        self.assertEqual(m.assemble([[1,2],[2,1]])[0],"degenerate-or-shared-node")
    def test_audit_counts(self):
        result=m.audit(self.db)
        self.assertEqual(sum(result["statusCounts"]["w"].values()),4)
        self.assertEqual(sum(result["statusCounts"]["r"].values()),2)
        self.assertEqual(sum(result["statusCounts"]["multipolygonAll"].values()),8)
        self.assertEqual(result["ringCounts"]["allOuter"],2)
        self.assertEqual(result["ringCounts"]["poiOuter"],1)

if __name__=="__main__":unittest.main()
