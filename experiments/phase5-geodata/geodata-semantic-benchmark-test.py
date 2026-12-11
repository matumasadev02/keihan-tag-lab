import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("bench",Path(__file__).with_name("geodata-semantic-benchmark.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class BenchmarkTest(unittest.TestCase):
    def test_fixed_suite(self):
        self.assertEqual(len(m.SUITE),10)
        self.assertEqual(len({name for name,_ in m.SUITE}),10)
        self.assertEqual(m.percentile95(list(range(1,31))),29)
        result=dict(status="research-only",missionEligible=False,totalMatches=0,statusCounts={},returned=0,resultTruncated=False)
        t=iter(range(6))
        records=m.run_queries(lambda q:result,"synthetic",suite=(m.SUITE[0],),clock=lambda:next(t))
        self.assertEqual(records[0]["seconds"],[1,1,1])
        count=iter(range(3))
        with self.assertRaises(ValueError):
            m.run_queries(lambda q:dict(result,totalMatches=next(count)),"synthetic",suite=(m.SUITE[0],),clock=lambda:0)

if __name__=="__main__":
    unittest.main()
