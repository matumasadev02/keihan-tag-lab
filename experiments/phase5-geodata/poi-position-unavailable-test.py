import importlib.util
from pathlib import Path
import sqlite3
import unittest

spec=importlib.util.spec_from_file_location("unavailable",Path(__file__).with_name("poi-position-unavailable.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class ReasonTest(unittest.TestCase):
    def test_reasons(self):
        src,areas=sqlite3.connect(":memory:"),sqlite3.connect(":memory:")
        try:
            m.stage.init_db(src)
            m.stage.ingest(src,["n1 T x135.5 y34.9","n2 T x137 y34.9"],(135,34,136,36))
            m.position.area.init(areas)
            areas.execute("INSERT INTO classification VALUES ('w',1,'simple-planar-area-candidate','unknown-area-semantics','semantics-not-supported',0)")
            areas.execute("INSERT INTO classification VALUES ('r',1,'structural:unsupported-relation-type','unknown-area-semantics','geometry-not-supported',0)")
            def pair(a,b):
                return dict(a=dict(kind=a[0],osmId=a[1]),b=dict(kind=b[0],osmId=b[1]),status="position-unavailable",missionEligible=False)
            rows,metrics=m.analyse(src,areas,[pair(("n",1),("w",1)),pair(("n",2),("r",1)),pair(("n",1),("r",1))])
            self.assertEqual(metrics["pairStatusCounts"],{"one-unavailable":2,"both-unavailable":1})
            self.assertEqual(metrics["distinctTypedEndpointCounts"],{"position-present":1,"semantics-not-supported":1,"node-outside":1,"geometry-not-supported":1})
            self.assertEqual(metrics["endpointOccurrenceCounts"]["geometry-not-supported"],2)
            self.assertEqual(rows[0]["endpointReasons"][1]["semanticStatus"],"unknown-area-semantics")
            with self.assertRaises(ValueError):
                m.analyse(src,areas,[pair(("n",1),("n",1))])
        finally:
            src.close()
            areas.close()

if __name__=="__main__":
    unittest.main()
