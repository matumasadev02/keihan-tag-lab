import importlib.util
from pathlib import Path
import sqlite3
import unittest

spec=importlib.util.spec_from_file_location("coord",Path(__file__).with_name("poi-coordinate-audit.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

def square(x,y,s):
    return [(x,y),(x+s,y),(x+s,y+s),(x,y+s),(x,y)]

class CoordinateTest(unittest.TestCase):
    def test_ring(self):
        self.assertEqual(m.polygon_status([square(0,0,10)],[]),"simple-planar-area-candidate")
        self.assertEqual(m.polygon_status([[(0,0),(10,10),(0,10),(10,0),(0,0)]],[]),"self-intersection")
        self.assertEqual(m.polygon_status([[(0,0),(10,0),(10,10),(10,0),(0,0)]],[]),"duplicate-coordinate")
        self.assertEqual(m.polygon_status([[(0,0),(10,0),(5,0),(5,5),(0,0)]],[]),"adjacent-overlap")
        self.assertEqual(m.polygon_status([square(0,0,10)],[],limit=0),"comparison-budget-exhausted")
    def test_holes_and_shells(self):
        shell=square(0,0,10)
        self.assertEqual(m.polygon_status([shell],[square(2,2,2)]),"simple-planar-area-candidate")
        self.assertEqual(m.polygon_status([shell],[square(20,20,2)]),"hole-not-in-one-outer")
        self.assertEqual(m.polygon_status([shell],[square(0,2,2)]),"ring-touch-or-cross")
        self.assertEqual(m.polygon_status([shell,square(20,0,3)],[]),"simple-planar-area-candidate")
        self.assertEqual(m.polygon_status([shell,square(2,2,2)],[]),"nested-same-role-unsupported")
        self.assertEqual(m.polygon_status([shell],[square(2,2,6),square(3,3,1)]),"nested-same-role-unsupported")
        self.assertEqual(m.locate((0,5),shell,m.Budget()),0)
        self.assertEqual(m.locate((5,5),shell[::-1],m.Budget()),1)
        self.assertEqual(m.locate((11,5),shell,m.Budget()),-1)
    def test_database(self):
        db=sqlite3.connect(":memory:")
        try:
            m.stage.init_db(db)
            m.stage.ingest(db,[
                "n1 T x135.5 y34.9","n2 T x135.6 y34.9","n3 T x135.6 y35",
                "n4 T x135.5 y35","n5 T x135.5 y34.9",
                "w10 Tleisure=park,area=yes Nn1,n2,n3,n4,n1",
                "w11 Ttourism=artwork,area=no Nn1,n2,n3,n4,n1",
                "w12 Tamenity=bench Nn1,n2",
                "w13 Tamenity=parking Nn1,n2,n3,n5,n1",
                "r20 Ttype=multipolygon,leisure=park Mw10@outer",
                "r21 Ttype=multipolygon Mw10@outer,w11@inner"
            ],(135,34,136,36))
            self.assertEqual(m.coordinates(db,[1,2,1]),[(1355000000,349000000),(1356000000,349000000),(1355000000,349000000)])
            self.assertIsNone(m.coordinates(db,[99]))
            result=m.audit(db)
            self.assertEqual(result["statusCounts"]["w"],{"simple-planar-area-candidate":2,
                "structural:open":1,"duplicate-coordinate":1})
            self.assertEqual(result["simpleWayAreaFlags"],{"explicit-yes":1,"explicit-no":1})
            self.assertEqual(result["statusCounts"]["r"],{"simple-planar-area-candidate":1})
            self.assertEqual(result["statusCounts"]["multipolygonAll"],{"simple-planar-area-candidate":1,
                "structural:outer-inner-shared-node":1})
        finally:
            db.close()

if __name__=="__main__":unittest.main()
