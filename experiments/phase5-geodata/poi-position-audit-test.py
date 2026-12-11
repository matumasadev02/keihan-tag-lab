import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("position",Path(__file__).with_name("poi-position-audit.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def ring(a,b,c,d):
    return [(a,b),(c,b),(c,d),(a,d),(a,b)]


class PositionTest(unittest.TestCase):
    def test_point_area(self):
        p=[dict(outer=ring(0,0,100,100),inner=[ring(20,20,40,40)])]
        for point,expected in [
                ((10,10),"point-inside-area"),((30,30),"point-in-hole"),
                ((20,30),"point-on-boundary"),((100,70),"point-on-boundary"),
                ((101,70),"point-outside-area")]:
            self.assertEqual(m.point_area(point,p),expected)
            self.assertEqual(m.compare(("area",p),("point",point))["status"],expected)
        self.assertEqual(m.point_area((10,10),p,0),"comparison-budget-exhausted")
    def test_comparisons(self):
        a=("point",(1350000000,349000000))
        self.assertEqual(m.compare(a,a),dict(status="point-coincident",distanceM=0))
        b=("point",(1350010000,349000000))
        self.assertGreater(m.compare(a,b)["distanceM"],0)
        self.assertEqual(m.compare(a,None)["status"],"position-unavailable")
        p=("area",[dict(outer=ring(0,0,100,100),inner=[])])
        q=("area",[dict(outer=ring(90,90,120,120),inner=[])])
        r=("area",[dict(outer=ring(101,101,120,120),inner=[])])
        self.assertEqual(m.compare(p,q)["status"],"area-bbox-overlap")
        self.assertEqual(m.compare(p,r)["status"],"area-bbox-disjoint")

if __name__=="__main__":
    unittest.main()
