import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("target",Path(__file__).with_name("wikidata-target-plan.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def claim(prop,qid,rank="normal",present=False):
    return dict(property=prop,status="direct-item-unverified",targetQid=qid,
                rank=rank,targetResponsePresent=present)


def entity(qid,claims=(),state=m.PRESENT):
    row=dict(qid=qid,status=state,missionEligible=False)
    if state==m.PRESENT:
        row["properties"]={p:[c for c in claims if c["property"]==p] for p in m.PROPERTIES}
    return row


class TargetTest(unittest.TestCase):
    def test_dedup_and_actions(self):
        rows=[entity("Q1",[claim("P31","Q9"),claim("P180","Q9"),
                           claim("P31","Q2",present=True),claim("P31","Q3"),
                           claim("P547","Q8","deprecated")]),
              entity("Q2",[claim("P279","Q9","preferred"),claim("P31","Q10","deprecated"),
                           claim("P31","Q10")]),entity("Q3",state="missing")]
        result=m.plan(rows)
        self.assertEqual(result["distinctTargets"],5)
        self.assertEqual(result["directTargetOccurrences"],{"present":1,"not-present":7})
        self.assertEqual(result["newRequestBatches"],[["Q9","Q10"]])
        self.assertEqual(result["targetActionCounts"],{"reuse-existing":1,"known-exception-hold":1,
                         "deprecated-only-hold":1,"new-request-candidate":2})
        q9=next(t for t in result["targets"] if t["qid"]=="Q9")
        self.assertEqual(q9["occurrences"],3)
        self.assertEqual(q9["distinctSourceQids"],2)
        self.assertEqual(q9["properties"],{"P31":1,"P180":1,"P279":1})
    def test_invalid_input(self):
        with self.assertRaises(ValueError):
            m.plan([entity("Q1"),entity("Q1")])
        with self.assertRaises(ValueError):
            m.plan([entity("Q1",[claim("P31","Q2",present=True)])])
        with self.assertRaises(ValueError):
            m.plan([entity("Q1",[claim("P31","Q0")])])
    def test_batch_limit(self):
        rows=[entity("Q1",[claim("P31",f"Q{i}") for i in range(100,151)])]
        result=m.plan(rows)
        self.assertEqual(list(map(len,result["newRequestBatches"])),[50,1])
        self.assertEqual(result["newRequestBatches"][-1],["Q150"])

if __name__=="__main__":
    unittest.main()
