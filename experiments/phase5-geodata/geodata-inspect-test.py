import importlib.util
from pathlib import Path
import sqlite3
import unittest

spec=importlib.util.spec_from_file_location("inspect_geo",Path(__file__).with_name("geodata-inspect.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class InspectTest(unittest.TestCase):
    def test_distance(self):
        db=sqlite3.connect(":memory:")
        try:
            db.executescript("CREATE TABLE candidate(id INTEGER PRIMARY KEY,lon REAL,lat REAL,tags_json TEXT); CREATE VIRTUAL TABLE candidate_rtree USING rtree(id,min_lon,max_lon,min_lat,max_lat);")
            for i,x,y in ((1,135.5,34.9),(2,135.501,34.9),(3,135.6,34.9)):
                db.execute("INSERT INTO candidate VALUES(?,?,?,'{}')",(i,x,y))
                db.execute("INSERT INTO candidate_rtree VALUES(?,?,?,?,?)",(i,x,x,y,y))
            self.assertEqual([x[1] for x in m.near_points(db,135.5,34.9,200)],[1,2])
        finally:
            db.close()

    def test_attribute_search(self):
        def row(q,label,claims):
            r=dict(qid=q,status=m.PRESENT,missionEligible=False,labels={"ja":label},
                   properties={p:[] for p in m.hierarchy.target.attrs.PROPERTIES})
            for p,t in claims:
                r["properties"][p].append(dict(property=p,targetQid=t,status="direct-item-unverified",rank="normal",hasQualifiers=False))
            return r
        rows=[row("Q1","像",[("P31","Q2"),("P180","Q4")]),row("Q2","彫像",[("P279","Q3")]),
              row("Q3","芸術作品",[]),row("Q4","人物例",[])]
        states,adj,_,_=m.hierarchy.make_graph(rows)
        attrs={r["qid"]:r for r in rows}
        candidates=[("n",1,{"wikidata":"Q1","artwork_type":"statue"},{"lon":135.5,"lat":34.9}),
                    ("w",1,{"wikidata":"Q1","artwork_type":"statue"},{"bbox":[135,34,136,35]})]
        result=m.search(candidates,attrs,states,adj,1,keyword="人物例",class_qids={"Q3"},tag=("artwork_type","statue"))
        self.assertEqual(result["totalMatches"],2)
        self.assertEqual(result["returned"],1)
        self.assertIn("P180 target label/alias",result["results"][0]["matchedBy"])
        self.assertIn("class:Q3:P279-depth=1",result["results"][0]["matchedBy"])
        self.assertFalse(result["results"][0]["missionEligible"])
        self.assertEqual(m.search(candidates,attrs,states,adj,10,keyword="不存在")["totalMatches"],0)

if __name__=="__main__":
    unittest.main()
