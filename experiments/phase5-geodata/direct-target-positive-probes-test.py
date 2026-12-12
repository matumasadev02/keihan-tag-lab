import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("probes",Path(__file__).with_name("direct-target-positive-probes.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class ProbeTest(unittest.TestCase):
    def test_actual_claims_and_absent(self):
        def claim(q):
            return dict(property="P180",targetQid=q,rank="normal",status="direct-item-unverified",hasQualifiers=False)
        attrs={"Q1":{"properties":{"P180":[claim("Q3"),claim("Q3"),claim("Q2")]}}}
        states={"Q1":m.geo.PRESENT}
        rows=[("n",1,{"wikidata":"Q1"},{"lon":1,"lat":2}),("w",1,{"wikidata":"Q1"},{"bbox":[1,2,3,4]})]
        result=m.probe(lambda:iter(rows),attrs,states,{},"s")
        self.assertEqual(result[0]["targetQid"],"Q2")
        self.assertEqual(result[0]["expectedMatches"],2)
        self.assertEqual(result[1]["status"],"no-linked-direct-target")
        with self.assertRaises(ValueError):
            m.select(rows+rows,attrs,states)
if __name__=="__main__":
    unittest.main()
