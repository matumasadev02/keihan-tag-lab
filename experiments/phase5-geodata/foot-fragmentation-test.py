import importlib.util
from pathlib import Path
import sqlite3
import unittest

spec=importlib.util.spec_from_file_location("fragment",Path(__file__).with_name("foot-fragmentation.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class FragmentTest(unittest.TestCase):
    def test_contacts_not_connections(self):
        src,graph=sqlite3.connect(":memory:"),sqlite3.connect(":memory:")
        try:
            m.stage.init_db(src)
            m.stage.ingest(src,[
                "n1 T x135.5 y34.9","n2 T x135.6 y34.9","n3 T x135.7 y34.9","n4 T x135.8 y34.9",
                "n5 T x135.9 y34.9","n6 T x135.9 y35",
                "w10 Thighway=footway Nn1,n2","w11 Thighway=path Nn3,n4",
                "w12 Thighway=primary Nn2,n3","w13 Thighway=path,access=private Nn1,n5",
                "w14 Thighway=primary Nn5,n6"
            ],(135,34,136,36))
            m.foot.build(src,graph)
            result=m.diagnose(src,graph)
            self.assertEqual(result["components"],2)
            self.assertEqual(result["componentSizeDistribution"],{"2-9":2})
            self.assertEqual(result["largestComponents"],[2,2])
            row=next(x for x in result["excludedWayContacts"] if x["highway"]=="primary")
            self.assertEqual(row["multiple-component-contacts"],1)
            self.assertEqual(row["no-component-contact"],1)
            self.assertEqual(graph.execute("SELECT count(*) FROM edge").fetchone()[0],2)
        finally:
            src.close()
            graph.close()
if __name__=="__main__":unittest.main()
