import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("comparison",Path(__file__).with_name("entrance-fixed-route-comparison.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class CompareTest(unittest.TestCase):
    def test_comparison(self):
        a=dict(status="research-path-found",distanceM=100)
        self.assertEqual(m.compare(a,dict(a,distanceM=90))["comparison"],"shorter")
        self.assertEqual(m.compare(a,a)["comparison"],"unchanged")
        self.assertEqual(m.compare(a,dict(status="visit-limit"))["comparison"],"lost-research-result")
        self.assertEqual(m.compare(dict(status="distance-limit"),a)["comparison"],"newly-reached")
        with self.assertRaises(ValueError):
            m.compare(a,dict(a,distanceM=101))
    def test_pairs(self):
        cases=[dict(variant=v,stationId=s,startHint=dict(startNodeId=1),missionEligible=False,
                    goals=[dict(goalNodeId=2,osmId=2,osmType="node",missionEligible=False,route=dict(status="distance-limit"))]) for v in m.VARIANTS for s in m.STATIONS]
        self.assertEqual(len(m.frozen_pairs(dict(cases=cases))["B2"]),3)
        with self.assertRaises(ValueError):
            m.frozen_pairs(dict(cases=cases[:-1]))
if __name__=="__main__":
    unittest.main()
