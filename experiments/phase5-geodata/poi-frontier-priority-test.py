import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("priority",Path(__file__).with_name("poi-frontier-priority.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def row(q,claims=()):
    r=dict(qid=q,status=m.hierarchy.PRESENT,missionEligible=False,
           properties={p:[] for p in m.hierarchy.target.attrs.PROPERTIES})
    for p,t in claims:
        r["properties"][p].append(dict(property=p,targetQid=t,status="direct-item-unverified",
                                      rank="normal",hasQualifiers=False))
    return r


class PriorityTest(unittest.TestCase):
    def test_rank_by_poi(self):
        initial=[row("Q1",[("P31","Q4")]),row("Q2",[("P31","Q5")]),row("Q3",[("P31","Q5")])]
        extra=[row("Q4",[("P279","Q6")]),row("Q5",[("P279","Q7")])]
        _,_,frontier,_=m.hierarchy.analyse(initial,extra)
        ranked,report=m.prioritise(initial,extra,{"Q1"},frontier)
        self.assertEqual([x["qid"] for x in ranked],["Q6","Q7"])
        self.assertEqual(ranked[0]["poiRootCount"],1)
        self.assertEqual(report["poiRootsWithUnresolvedFrontier"],1)
        self.assertEqual(report["poiReachableFrontierQids"],1)
        self.assertEqual(report["budgetComparisons"]["poiRoots"][0]["poiRootsWithAllCurrentFrontierSelected"],1)
        with self.assertRaises(ValueError):
            m.prioritise(initial,extra,{"Q1"},[])
        with self.assertRaises(ValueError):
            m.prioritise(initial,extra,{"Q99"},frontier)

if __name__=="__main__":
    unittest.main()
