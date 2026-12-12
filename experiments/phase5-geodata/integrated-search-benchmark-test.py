import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("benchmark",Path(__file__).with_name("integrated-search-benchmark.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class BenchmarkTest(unittest.TestCase):
    def test_plan(self):
        p=m.plan("s")
        self.assertEqual(len(p),10)
        self.assertEqual(len({q["queryId"] for _,q in p}),10)
        self.assertEqual([sum(k==x for k,_ in p) for x in ("semantic","spatial","route")],[3,3,4])
    def test_measure(self):
        q=m.plan("s")[0]
        r=dict(status="research-only",missionEligible=False,scanned=2,totalMatches=1,returned=1)
        row=m.measure(lambda k,q:r,[q])[0]
        self.assertEqual(len(row["seconds"]),3)
        self.assertEqual(row["metrics"]["matches"],1)
        it=iter([r,dict(r,scanned=3),r])
        with self.assertRaises(ValueError):
            m.measure(lambda k,q:next(it),[q])
if __name__=="__main__":
    unittest.main()
