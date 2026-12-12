import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("benchmark",Path(__file__).with_name("semantic-cache-benchmark.py"))
b=importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)
class Tests(unittest.TestCase):
    def test_cache_keeps_unknowns_and_full_result(self):
        rows=[("n",1,{"name":"京都","tourism":"artwork"},{"lon":1,"lat":2}),
              ("w",1,{"name":"京都"},{"bbox":[1,2,3,4]}),
              ("n",2,{},{"lon":1,"lat":2})]
        q=dict(queryId="name",snapshotId="fixture",scope="all",limit=1,filters={"name":"京都"})
        def run(source,q):
            return b.semantic.search(source,{}, {}, {},q)
        cache=b.candidate_cache(lambda:iter(rows))
        original=run(iter(rows),q)
        self.assertEqual(original,run(iter(cache),q))
        self.assertEqual(original["statusCounts"][b.semantic.UNKNOWN],1)
        self.assertEqual(original["totalMatches"],2)
        self.assertTrue(original["resultTruncated"])
        p=b.profile_semantic(lambda:iter(cache),run,q)
        self.assertEqual(p["resultSha256"],b.result_hash(original))
        self.assertGreaterEqual(p["otherSeconds"],0)
        with self.assertRaises(ValueError):
            b.candidate_cache(lambda:iter(rows+[rows[0]]))
    def test_prior_scope_and_query_order(self):
        obs=[(s,{"name":"test"},{}) for s in b.STATIONS]
        suite=b.requests("snapshot",obs)
        report=dict(schema="phase5-overlay-b3e-loaded-benchmark-v1",head=b.PRIOR_HEAD,inputSha256={},snapshotId="snapshot",
                    missionEligible=False,queryCount=11,measurementCount=33,actualDirectionCalls=18,
                    queries=[dict(kind=k,query=q,resultSha256="fixture") for k,q in suite])
        self.assertEqual(len(b.verify_prior(report,{},suite,"snapshot")),11)
        report["queries"].reverse()
        with self.assertRaises(ValueError):
            b.verify_prior(report,{},suite,"snapshot")
if __name__=="__main__":
    unittest.main()
