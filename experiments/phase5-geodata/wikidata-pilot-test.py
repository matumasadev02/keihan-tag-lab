import importlib.util
import json
from pathlib import Path
import unittest
from urllib.parse import urlsplit,parse_qs

spec=importlib.util.spec_from_file_location("pilot",Path(__file__).with_name("wikidata-pilot.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class Response:
    status=200
    def __init__(self,data,headers=None):
        self.raw=json.dumps(data).encode()
        self.headers=headers or {}
    def __enter__(self):return self
    def __exit__(self,*args):pass
    def read(self,n):return self.raw[:n]

class Opener:
    def __init__(self,responses):self.responses=iter(responses);self.requests=[]
    def open(self,req,timeout):self.requests.append(req);return next(self.responses)

class PilotTest(unittest.TestCase):
    def test_plan(self):
        batches=m.plan_batches(["Q"+str(i) for i in range(5426,0,-1)])
        self.assertEqual(len(batches),109)
        self.assertEqual(batches[0],["Q"+str(i) for i in range(1,51)])
        self.assertEqual(len(batches[-1]),26)
        for q in [["Q0"],["Q01"],["Q1","Q1"],["Q1;Q2"]]:
            with self.assertRaises(ValueError):m.plan_batches(q)
        url=urlsplit(m.request_url(["Q9","Q2"]))
        self.assertEqual(url.netloc,"www.wikidata.org")
        self.assertEqual(parse_qs(url.query)["ids"],["Q2|Q9"])
        self.assertEqual(parse_qs(url.query)["maxlag"],["5"])
    def test_classification(self):
        rows,extra=m.classify(["Q1","Q2","Q3","Q4"],{"entities":{
            "Q1":{"id":"Q1","type":"item","lastrevid":7},
            "Q2":{"missing":""},"Q3":{"id":"Q8"},"Q8":{}}})
        self.assertEqual([r["status"] for r in rows],["response-present-unverified","missing","identity-mismatch","unresolved"])
        self.assertEqual(extra,["Q8"])
    def test_retry(self):
        opener=Opener([Response({"error":{"code":"maxlag"}},{"Retry-After":"8"}),
            Response({"entities":{"Q1":{"id":"Q1","type":"item","lastrevid":7}}})])
        waits=[]
        raw,rows,extra,n=m.fetch_batch(["Q1"],"fixture",opener,waits.append)
        self.assertEqual(waits,[8])
        self.assertEqual(n,2)
        self.assertEqual(rows[0]["revision"],7)
        with self.assertRaises(RuntimeError):m.retry_delay("121",1)
        with self.assertRaises(RuntimeError):
            m.fetch_batch(["Q1"],"fixture",Opener([Response({"error":{"code":"maxlag"}})]*3),lambda _:None)

if __name__=="__main__":unittest.main()
