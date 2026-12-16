import importlib.util
from pathlib import Path
import unittest
import tempfile

spec=importlib.util.spec_from_file_location("common",Path(__file__).with_name("common-search.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

def path(seconds):
    return dict(status="research-path-found",assumedWalkSeconds=seconds,visited=1)
def pair():
    return dict(outbound=path(10),returnRoute=path(20),roundTripResearchPath=True,missionEligible=False)

class Tests(unittest.TestCase):
    def test_route_evidence_and_missing_start(self):
        row=dict(osmType="node",osmId=1)
        index=({"a":[2,3]},{("a",1):4},{("a",1,2):pair()})
        rt=dict(startPolicy="recorded-hint-research-only",maxRoundTripSeconds=30)
        calls=[]
        def run(a,b):
            calls.append((a,b))
            return pair()
        res=m.attach(row,"a",rt,index,run)
        self.assertEqual(res["routeStatus"],"some-recorded-start-within-bound")
        self.assertEqual(calls,[(2,4)])
        self.assertFalse(res["allRecordedStartsWithinBound"])
        self.assertEqual(res["routePairs"][1]["status"],"untested")
        self.assertEqual(res["actualDirectionCalls"],2)
        self.assertFalse(res["missionEligible"])
        res=m.attach(row,"a",dict(rt,maxRoundTripSeconds=29),index,run)
        self.assertEqual(res["routeStatus"],"unknown-or-incomplete")
        self.assertEqual(res["routePairs"][0]["status"],"walk-time-bound-exceeded")
        self.assertEqual(m.attach(row,"a",dict(rt,startPolicy="confirmed-only"),index,run)["actualDirectionCalls"],0)
        self.assertEqual(m.attach(dict(row,osmId=9),"a",rt,index,run)["routeReason"],"no-fixed-observation-evidence")
        with self.assertRaises(ValueError):
            m.attach(row,"a",rt,index,lambda a,b:dict(pair(),roundTripResearchPath=False))
    def test_cache_semantic_typed_identity_and_overlay(self):
        cache=(("n",1,{"name":"test"},{"lon":1,"lat":2}),("w",1,{"name":"test"},{"bbox":[1,2,3,4]}))
        search=m.Search(None,cache,{("w",1)},{},{},{},{},({}, {}, {}),None,"s")
        q=dict(queryId="q",snapshotId="s",scope="all",limit=10,filters={"name":"test"})
        res=search.run(q)
        self.assertEqual(res["totalMatches"],2)
        self.assertEqual(res["results"][1]["candidateSource"],"fixed-area-overlay")
        self.assertEqual(res["results"][1]["routeStatus"],"unknown-connection")
        with self.assertRaises(ValueError):
            search.run(dict(q,snapshotId="wrong"))
    def test_suite_and_bounds(self):
        obs=[(s,{"name":"test"},{}) for s in m.loaded.STATIONS]
        suite=m.suite("s",obs)
        self.assertEqual(len(suite),14)
        self.assertEqual(len({q["queryId"] for q in suite}),14)
        stations={s:{} for s in m.loaded.STATIONS}
        route=suite[-1]
        self.assertEqual(m.validate(route,stations,"s")[0],"route")
        with self.assertRaises(ValueError):
            m.validate(dict(route,limit=21),stations,"s")
        with self.assertRaises(ValueError):
            m.validate(dict(route,route=dict(route["route"],maxRoundTripSeconds=0)),stations,"s")
    def test_area_bbox_preserves_typed_ids_and_unknown_route(self):
        cache=(("n",1,{"name":"test"},{"lon":135,"lat":35}),
            ("w",1,{"name":"test"},{"bbox":[134.999,34.999,135.001,35.001]}),
            ("r",1,{"name":"test"},{"bbox":[135,35,135.02,35.02]}),
            ("w",2,{"name":"test"},{"bbox":[136,36,137,37]}))
        search=m.Search(None,cache,{("w",1)},{},{},{},{"a":{"lng":135,"lat":35}},({}, {}, {}),None,"s")
        q=dict(queryId="q",snapshotId="s",scope=dict(stationIds=["a"],radiusM=1000,geometry="area-bbox"),limit=10,filters={"name":"test"})
        res=search.run(q)
        self.assertEqual(res["groups"][0]["totalMatches"],2)
        for row in res["groups"][0]["results"]:
            self.assertEqual(row["spatialStatus"],"bbox-overlap-hint")
            self.assertEqual(row["routeStatus"],"unknown-connection")
            self.assertIsNone(row["distanceM"])
        self.assertFalse(res["missionEligible"])
        with self.assertRaises(ValueError):
            search.run(dict(q,route=dict(startPolicy="confirmed-only",maxRoundTripSeconds=60)))
        self.assertEqual(len(m.coverage_suite("s")),6)

    def test_query_path(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d).resolve()
            p=root/"q.json"
            out=root/"out.json"
            p.write_text("{}",encoding="utf-8")
            self.assertEqual(m.validate_query_path(p,out),m.geo.stage.file_hash(p))
            with self.assertRaises(ValueError):m.validate_query_path(Path("q.json"),out)
            with self.assertRaises(ValueError):m.validate_query_path(p,p)
            link=root/"link.json"
            link.symlink_to(p)
            with self.assertRaises(ValueError):m.validate_query_path(link,out)
if __name__=="__main__":
    unittest.main()
