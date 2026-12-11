import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("hierarchy",Path(__file__).with_name("wikidata-hierarchy.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

def row(q,claims=(),status=m.PRESENT):
    r=dict(qid=q,status=status,missionEligible=False)
    if status==m.PRESENT:
        r["properties"]={p:[] for p in m.target.attrs.PROPERTIES}
        for p,v,rank in claims:
            r["properties"][p].append(dict(property=p,targetQid=v,status="direct-item-unverified",
                rank=rank,hasQualifiers=False,statementId=q+"$"+p+v))
    return r

class HierarchyTest(unittest.TestCase):
    def test_cycles_and_frontier(self):
        initial=[row("Q1",[("P31","Q2","normal"),("P31","Q9","deprecated"),("P180","Q8","normal")]),
                 row("Q5",[("P31","Q2","preferred")])]
        extra=[row("Q2",[("P279","Q3","normal"),("P31","Q8","normal")]),
               row("Q3",[("P279","Q2","normal"),("P279","Q4","normal")])]
        edges,roots,frontier,report=m.analyse(initial,extra)
        self.assertEqual(report["cyclicP279Components"],1)
        self.assertEqual(report["cyclicP279Vertices"],2)
        self.assertEqual(report["distinctEdgesByProperty"],{"P31":3,"P279":3})
        self.assertEqual(frontier,[dict(qid="Q4",status="not-requested",rootCount=2,minP279Depth=2)])
        self.assertEqual([r["reachedCount"] for r in roots],[3,3])
        self.assertTrue(all(e["missionEligible"] is False for e in edges))
    def test_bounds_and_shortest_depth(self):
        rows=[row("Q1",[("P31","Q2","normal"),("P31","Q3","normal")]),
              row("Q2",[("P279","Q3","normal")]),row("Q3",[("P279","Q4","normal")]),
              row("Q4",status="missing")]
        states,adj,_,_=m.make_graph(rows)
        seen,pending,cut,ex=m.reach("Q1",adj,states,depth=0)
        self.assertEqual(seen,{"Q2":0,"Q3":0})
        self.assertTrue(cut)
        self.assertFalse(ex)
        seen,pending,cut,ex=m.reach("Q1",adj,states,depth=1)
        self.assertEqual(pending,{"Q4":(1,"missing")})
        self.assertFalse(cut)
        self.assertTrue(m.reach("Q1",adj,states,limit=1)[3])
    def test_same_depth_no_false_cut(self):
        states,adj,_,_=m.make_graph([row("Q1",[("P31","Q2","normal"),("P31","Q3","normal")]),
            row("Q2",[("P279","Q3","normal")]),row("Q3",[("P279","Q3","normal")])])
        self.assertFalse(m.reach("Q1",adj,states,depth=0)[2])
        self.assertEqual(m.cycle_components(adj["P279"],states),[["Q3"]])
if __name__=="__main__":unittest.main()
