import importlib.util
from pathlib import Path
import sqlite3
import unittest

spec=importlib.util.spec_from_file_location("variants",Path(__file__).with_name("foot-road-variants.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class VariantTest(unittest.TestCase):
    def test_classification(self):
        for v in m.VARIANTS:
            self.assertEqual(m.classify({"highway":"footway"},v),"default-foot-trial")
            self.assertEqual(m.classify({"highway":"motorway","foot":"yes"},v),"highway-outside-trial")
        self.assertEqual(m.classify({"highway":"unclassified","foot":"yes"},"A"),"highway-outside-trial")
        self.assertEqual(m.classify({"highway":"unclassified","foot":"yes"},"B1"),"explicit-foot-trial")
        self.assertEqual(m.classify({"highway":"unclassified"},"B1"),"highway-outside-trial")
        self.assertEqual(m.classify({"highway":"unclassified"},"B2"),"default-foot-trial")
        self.assertEqual(m.classify({"highway":"tertiary"},"B2"),"highway-outside-trial")
        self.assertEqual(m.classify({"highway":"tertiary"},"B3"),"default-foot-trial")
        for tags,expected in [
            ({"access":"private"},"access-unknown-or-restricted"),
            ({"oneway":"yes"},"direction-or-condition-unsupported"),
            ({"bridge":"yes"},"structure-or-area-unsupported"),
            ({"foot":"no"},"access-unknown-or-restricted")]:
            self.assertEqual(m.classify({"highway":"unclassified",**tags},"B3"),expected)
    def test_component_and_station_contacts(self):
        src=sqlite3.connect(":memory:")
        try:
            m.stage.init_db(src)
            m.stage.ingest(src,[
                "n1 T x135.500 y34.900",
                "n2 T x135.501 y34.900","n3 T x135.502 y34.900",
                "n4 T x135.503 y34.900",
                "n5 Trailway=subway_entrance x135.500 y34.901",
                "n6 Trailway=train_station_entrance x135.503 y34.900",
                "w10 Thighway=footway Nn1,n2","w11 Thighway=footway Nn3,n4",
                "w12 Thighway=unclassified,foot=yes Nn2,n3",
                "w13 Thighway=footway Nn1,n5","w14 Thighway=footway Nn3,n6"
            ],(135,34,136,36))
            results=[]
            for v in m.VARIANTS:
                dst=sqlite3.connect(":memory:")
                try:
                    results.append(m.run_variant(src,dst,v,[dict(id="s",lng=135.5,lat=34.9)]))
                finally:
                    dst.close()
            self.assertEqual([r["components"] for r in results],[2,1,1,1])
            s=results[0]["stations"][0]
            self.assertEqual(s["proximity"]["500"]["components"],2)
            self.assertEqual([r["sharedGraphNode"] for r in s["railwayTaggedNodesWithin500m"]],[False,False])
        finally:
            src.close()
if __name__=="__main__":unittest.main()
