import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("spatial",Path(__file__).with_name("geodata-spatial-query.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class SpatialTest(unittest.TestCase):
    def test_scope(self):
        stations={"a":{"lng":135.7,"lat":35.0},"b":{"lng":135.8,"lat":35.0}}
        q=dict(queryId="q",snapshotId="s",scope={"stationIds":["b","a"],"radiusM":1000},limit=1,filters={"tag":{"key":"tourism","value":"artwork"}})
        self.assertEqual(m.validate(q,stations)[1],["a","b"])
        for scope in ({"stationIds":["a","a"],"radiusM":1000},{"stationIds":["c"],"radiusM":1000},{"stationIds":["a"],"radiusM":True},{"stationIds":["a"],"radiusM":5001}):
            with self.assertRaises(ValueError):
                m.validate(dict(q,scope=scope),stations)
        old=m.geo.near_points
        try:
            m.geo.near_points=lambda db,x,y,r: iter([("n",1,{"tourism":"artwork"},{"lon":x+.005,"lat":y,"straightLineDistanceM":456}),("n",2,{"tourism":"artwork"},{"lon":x+.001,"lat":y,"straightLineDistanceM":91})])
            result=m.search(None,{}, {}, {},stations,q)
            self.assertEqual([g["stationId"] for g in result["groups"]],["a","b"])
            for g in result["groups"]:
                self.assertEqual(g["totalMatches"],2)
                self.assertEqual(g["results"][0]["osmId"],2)
                self.assertIsNone(g["results"][0]["distanceM"])
                self.assertTrue(g["resultTruncated"])
        finally:
            m.geo.near_points=old

if __name__=="__main__":
    unittest.main()
