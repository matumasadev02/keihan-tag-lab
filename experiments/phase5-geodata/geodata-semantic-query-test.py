import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("query",Path(__file__).with_name("geodata-semantic-query.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

def row(q, pairs=()):
    r=dict(qid=q,status=m.geo.PRESENT,missionEligible=False,labels={"ja":"例"},properties={p:[] for p in ("P31","P279","P180","P547")})
    for p,t in pairs:
        r["properties"][p].append(dict(property=p,targetQid=t,rank="normal",status="direct-item-unverified",hasQualifiers=True))
    return r

def query(filters,limit=10):
    return dict(queryId="test",snapshotId="synthetic",scope="all",limit=limit,filters=filters)

class QueryTest(unittest.TestCase):
    def setUp(self):
        rows=[row("Q1",[("P31","Q2"),("P180","Q4")]),row("Q2",[("P279","Q3")]),row("Q4")]
        self.attrs={r["qid"]:r for r in rows}
        self.states,self.adj,_,_=m.geo.hierarchy.make_graph(rows)
        self.candidates=[("w",1,{"wikidata":"Q1","tourism":"artwork"},{"bbox":[1,2,3,4]}),
                         ("n",1,{"wikidata":"Q1","tourism":"artwork"},{"lon":1,"lat":2}),
                         ("n",2,{"wikidata":"Q9"},{"lon":1,"lat":2})]
    def run_query(self,f,limit=10):
        return m.search(self.candidates,self.attrs,self.states,self.adj,query(f,limit))
    def test_typed_identity_and_direct(self):
        result=self.run_query({"depictsQid":"Q4","tag":{"key":"tourism","value":"artwork"}},1)
        self.assertEqual(result["totalMatches"],2)
        self.assertEqual(result["statusCounts"][m.NO],1)
        self.assertTrue(result["resultTruncated"])
        self.assertEqual(result["results"][0]["osmType"],"node")
        self.assertFalse(result["results"][0]["missionEligible"])
        self.assertTrue(result["results"][0]["matchedBy"][0]["hasQualifiers"])
        self.assertEqual(self.run_query({"commemoratesQid":"Q4"})["totalMatches"],0)
    def test_bounded_class_and_unknown(self):
        r=self.run_query({"classQid":"Q3"})
        self.assertEqual(r["totalMatches"],2)
        self.assertEqual(r["classificationIncompleteCount"],2)
        r=self.run_query({"classQid":"Q99"})
        self.assertEqual(r["statusCounts"][m.UNKNOWN],3)
    def test_name_not_depiction(self):
        self.assertEqual(self.run_query({"name":"例"})["totalMatches"],2)
        self.assertEqual(self.run_query({"name":"none"})["statusCounts"][m.UNKNOWN],1)
    def test_invalid(self):
        for f in ({},{"route":True},{"classQid":"bad"}):
            with self.assertRaises(ValueError):
                self.run_query(f)
        with self.assertRaises(ValueError):
            self.run_query({"classQid":"Q2"},True)
        with self.assertRaises(ValueError):
            m.search(self.candidates+self.candidates,self.attrs,self.states,self.adj,query({"classQid":"Q2"}))

if __name__=="__main__":
    unittest.main()
