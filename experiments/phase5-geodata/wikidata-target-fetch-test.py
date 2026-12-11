import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

spec=importlib.util.spec_from_file_location("fetch",Path(__file__).with_name("wikidata-target-fetch.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def row(q,prior,action,rank="normal"):
    return dict(qid=q,priorStatus=prior,action=action,occurrences=1,references=[dict(rank=rank)])


class FetchTest(unittest.TestCase):
    def test_fixed_plan(self):
        e=dict(schema="phase5-wikidata-target-plan-v1",head="x",attributeSha256="a",
            attributeReportSha256="b",manifestSha256="c",license="CC0-1.0",status="plan-only",
            missionEligible=False,distinctTargets=4,targetActionCounts={
                "new-request-candidate":2,"deprecated-only-hold":1,"reuse-existing":1},
            newRequestQids=2,newRequestBatches=1)
        plan={**e,"targets":[row("Q1","response-present-unverified","reuse-existing"),
            row("Q8","not-requested","deprecated-only-hold","deprecated"),
            row("Q9","not-requested","new-request-candidate"),
            row("Q10","not-requested","new-request-candidate")],"newRequestBatches":[["Q9","Q10"]]}
        self.assertEqual(m.validate_plan(plan,e),[["Q9","Q10"]])
        with self.assertRaises(ValueError):
            m.validate_plan({**plan,"newRequestBatches":[["Q1","Q9"]]},e)
        with self.assertRaises(ValueError):
            m.validate_plan({**plan,"targets":[*plan["targets"],plan["targets"][0]]},e)
        plan["targets"][1]["action"]="new-request-candidate"
        with self.assertRaises(ValueError):
            m.validate_plan(plan,e)
    def test_resume_no_duplicate_requests(self):
        with TemporaryDirectory() as tmp:
            out=Path(tmp)
            calls=[]
            waits=[]
            def fetch(qids,ua):
                calls.append(qids)
                return json.dumps({"entities":{q:{"id":q,"type":"item","lastrevid":1} for q in qids}}).encode(),[],[],1
            batches=[["Q1"],["Q2"]]
            self.assertEqual(m.run_checkpoints(out,batches,False,2,"",fetch,waits.append),{})
            result=m.run_checkpoints(out,batches,True,1,"",fetch,waits.append)
            self.assertEqual(len(result),1)
            self.assertEqual(calls,[["Q1"]])
            result=m.run_checkpoints(out,batches,True,2,"",fetch,waits.append)
            self.assertEqual(len(result),2)
            self.assertEqual(calls,[["Q1"],["Q2"]])
            self.assertEqual(waits,[5,5])
            self.assertEqual(m.run_checkpoints(out,batches,True,2,"",fetch,waits.append),result)
            self.assertEqual(len(calls),2)
            (out/"batch-001"/"batch-001.json").write_bytes(b"{}")
            with self.assertRaises(ValueError):
                m.run_checkpoints(out,batches,False,2,"",fetch,waits.append)
if __name__=="__main__":
    unittest.main()
