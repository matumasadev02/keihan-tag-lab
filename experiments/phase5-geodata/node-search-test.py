import importlib.util
from pathlib import Path
import sqlite3
import unittest

spec=importlib.util.spec_from_file_location("node_search",Path(__file__).with_name("node-search.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class SearchTest(unittest.TestCase):
    def test_index_and_diagnostics(self):
        src=sqlite3.connect(":memory:")
        db=sqlite3.connect(":memory:")
        try:
            m.stage.init_db(src)
            m.stage.ingest(src,[
                "n1 Ttourism=artwork,wikidata=Q42 x135.5 y34.9",
                "n2 Tamenity=bench,wikidata=Q42 x135.501 y34.9",
                "n3 Tamenity=bench,wikidata=bad x135.9 y34.9",
                "n4 Thighway=traffic_signals x135.5 y34.9",
                "w1 Ttourism=artwork Nn1,n2",
                "r1 Ttype=restriction,restriction=no_left_turn Mw99@from,n1@via,w1@to",
            ],(135.4,34.6,135.8,35.1))
            result=m.build(src,db)
            self.assertEqual(result,dict(insideNodeCandidates=2,uniqueQids=1,invalidQidObjects=1,qidSourceObjects=2))
            self.assertEqual(m.within(db,135.5,34.9,500),[1,2])
            self.assertEqual(m.within(db,135.5,34.9,50),[1])
            self.assertEqual(db.execute("SELECT DISTINCT mission_eligible FROM candidate").fetchall(),[(0,)])
            self.assertEqual(m.diagnostics(src)["incompleteRestrictions"][0]["missing"],[dict(kind="w",id=99,role="from")])
            with self.assertRaises(ValueError):
                m.within(db,135.5,34.9,-1)
        finally:
            src.close()
            db.close()

if __name__=="__main__":
    unittest.main()
