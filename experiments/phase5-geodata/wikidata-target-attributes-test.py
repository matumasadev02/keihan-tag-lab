import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("target",Path(__file__).with_name("wikidata-target-attributes.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def row(q,claims=(),status=m.PRESENT):
    result=dict(qid=q,status=status,missionEligible=False)
    if status==m.PRESENT:
        result["properties"]={p:[] for p in m.attrs.PROPERTIES}
        for prop,target,rank in claims:
            result["properties"][prop].append(dict(property=prop,targetQid=target,
                status="direct-item-unverified",rank=rank))
    return result


class CoverageTest(unittest.TestCase):
    def test_combined_scope(self):
        initial=[row("Q1",[("P31","Q2","normal"),("P31","Q3","normal"),
                           ("P180","Q9","deprecated")]),row("Q3",status="missing")]
        additional=[row("Q2",[("P279","Q1","normal"),("P279","Q8","preferred"),
                              ("P279","Q8","normal")])]
        result=m.coverage(initial,additional)
        self.assertEqual(result["combinedEntityStatusCounts"],{m.PRESENT:2,"missing":1})
        first=result["combinedTargetCoverage"]["initial"]
        self.assertEqual(first["occurrencesByProperty"]["P31"],{m.PRESENT:1,"missing":1})
        self.assertEqual(first["unresolvedNondeprecatedDistinctOverall"],1)
        second=result["combinedTargetCoverage"]["additional"]
        self.assertEqual(second["occurrencesByProperty"]["P279"],{m.PRESENT:1,"not-requested":2})
        self.assertEqual(second["unresolvedNondeprecatedDistinctOverall"],1)
    def test_invalid(self):
        with self.assertRaises(ValueError):
            m.coverage([row("Q1")],[row("Q1")])
        with self.assertRaises(ValueError):
            m.coverage([row("Q1",[("P31","Q0","normal")])],[])
        with self.assertRaises(ValueError):
            m.coverage([{**row("Q1"),"missionEligible":True}],[])

if __name__=="__main__":
    unittest.main()
