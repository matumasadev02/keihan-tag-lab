import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("benchmark",Path(__file__).with_name("overlay-b3e-loaded-benchmark.py"))
b=importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)
class Test(unittest.TestCase):
    def test_fixed_suite(self):
        obs=[(s,{"name":"test"}, {}) for s in b.STATIONS]
        rows=b.requests("snapshot",obs)
        self.assertEqual(len(rows),11)
        self.assertEqual(len({q["queryId"] for _,q in rows}),11)
        self.assertEqual([k for k,_ in rows].count("route"),3)
        self.assertEqual([k for k,_ in rows].count("spatial"),2)
        self.assertEqual([k for k,_ in rows].count("semantic"),6)
    def test_selection_independent_of_success(self):
        cases=[]
        for s in b.STATIONS:
            row=dict(poiNodeId=1,options=[dict(status="no-mapped-way-conflict-found",observationNodeId=7,missionEligible=False)])
            p=dict(poiNodeId=1,startNodeId=2,observationNodeId=7,missionEligible=False,stationOwnership="unknown",roundTripResearchPath=False)
            cases.append(dict(stationId=s,selected=[row],pairs=[dict(p,startNodeId=3,roundTripResearchPath=True),p]))
        report=dict(schema="phase5-observation-point-probes-v1",head=b.HEAD,missionEligible=False,publicProposal=None,stationCases=cases)
        self.assertTrue(all(p["startNodeId"]==2 and not p["roundTripResearchPath"] for _,_,p in b.pairs(report)))
        cases[0]["pairs"][1]["missionEligible"]=True
        with self.assertRaises(ValueError):
            b.pairs(report)
if __name__=="__main__":
    unittest.main()
