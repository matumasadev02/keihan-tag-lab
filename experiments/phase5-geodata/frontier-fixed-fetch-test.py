import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("fixed",Path(__file__).with_name("frontier-fixed-fetch.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class FixedTest(unittest.TestCase):
    def test_scope(self):
        e=dict(head="h",candidateSha256="c",preflightSha256="p",pairCount=23278)
        qids=[f"Q{i}" for i in range(1,201)]
        c=dict(schema="phase5-poi-frontier-candidate-plan-v1",status="offline-candidates-only",head="h",budget=200,fetchAuthorized=False,missionEligible=False,pairCount=23278,candidates=[dict(qid=q) for q in qids])
        p=dict(schema="phase5-frontier-fetch-preflight-v1",status="preflight-only",head="h",budget=200,fetchAuthorized=False,missionEligible=False,candidateSha256="c",endpoint=m.pilot.ENDPOINT,maxBatchSize=50,maxAttemptsPerBatch=m.pilot.MAX_ATTEMPTS,maxResponseBytes=m.pilot.MAX_BYTES,minimumBatchIntervalSeconds=5,batches=m.pilot.plan_batches(qids))
        self.assertEqual(len(m.validate(c,p,e)),4)
        with self.assertRaises(ValueError):
            m.validate(c,dict(p,batches=p["batches"][:-1]),e)
        a=dict(schema="phase5-frontier-owner-approval-v1",candidateSha256="c",preflightSha256="p",budget=200,purpose=m.PURPOSE,approved=True,ownerDecisionReference="synthetic-test")
        self.assertTrue(m.approval_ok(a,e))
        for bad in (dict(a,approved=False),dict(a,candidateSha256="other"),dict(a,budget=201),dict(a,ownerDecisionReference="")):
            self.assertFalse(m.approval_ok(bad,e))
if __name__=="__main__":
    unittest.main()
