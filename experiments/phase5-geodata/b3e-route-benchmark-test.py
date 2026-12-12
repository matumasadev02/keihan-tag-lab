import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("benchmark",Path(__file__).with_name("b3e-route-benchmark.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class BenchmarkTest(unittest.TestCase):
    def test_measure(self):
        p=dict(startNodeId=1,goalNodeId=2,missionEligible=False,
            outbound=dict(status="distance-limit",visited=4),returnRoute=dict(status="distance-limit",visited=5),
            roundTripResearchPath=False)
        result=m.measure(lambda a,b:m.expected(p),[("s",p)])[0]
        self.assertEqual(len(result["seconds"]),3)
        self.assertEqual(result["routeCallsPerRepeat"],2)
        self.assertEqual(result["visitedVertices"],9)
        with self.assertRaises(ValueError):
            m.measure(lambda a,b:dict(m.expected(p),roundTripResearchPath=True),[("s",p)])
    def test_plan(self):
        cases=[]
        for station in ["a","b","c"]:
            pairs=[]
            for i in range(11):
                p=dict(startNodeId=i+1,goalNodeId=20,missionEligible=False,stationOwnership="unknown",
                       outbound=dict(status="distance-limit" if i==10 else "research-path-found"),
                       returnRoute=dict(status="distance-limit" if i==10 else "research-path-found"))
                pairs.append(p)
            cases.append(dict(stationId=station,pairs=pairs))
        selected=m.plan(dict(cases=cases))
        self.assertEqual(len(selected),10)
        self.assertEqual(len({(s,p["outbound"]["status"]) for s,p in selected}),6)
if __name__=="__main__":
    unittest.main()
