import importlib.util
from pathlib import Path
import sqlite3
import unittest
spec=importlib.util.spec_from_file_location("contact",Path(__file__).with_name("poi-contact-evidence.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class ContactTest(unittest.TestCase):
    def test_membership_not_edge(self):
        src=sqlite3.connect(":memory:")
        graph=sqlite3.connect(":memory:")
        self.addCleanup(src.close)
        self.addCleanup(graph.close)
        src.executescript("""CREATE TABLE node(id,lon,lat,inside_boundary,tags_json);
        CREATE TABLE way(id,tags_json,node_refs_json);
        CREATE TABLE relation(id,tags_json);
        CREATE TABLE relation_member(member_id,relation_id,ordinal,role,member_kind);
        INSERT INTO node VALUES(1,135,35,1,'{"tourism":"artwork"}');
        INSERT INTO way VALUES(8,'{"highway":"footway"}','[1,2]');
        INSERT INTO relation VALUES(9,'{"type":"site"}');
        INSERT INTO relation_member VALUES(1,9,0,'','n');""")
        graph.executescript("""CREATE TABLE vertex(node_id,lon,lat);
        CREATE TABLE way_classification(way_id,status);
        INSERT INTO vertex VALUES(2,135.0001,35); INSERT INTO vertex VALUES(3,136,35);""")
        r=m.inspect(src,graph,{1:("a",dict(name="art",geometry=dict(lon=135,lat=35)))})[0]
        self.assertFalse(r["exactGraphVertex"])
        self.assertEqual(r["wayMemberCount"],1)
        self.assertTrue(r["wayHints"][0]["adjacentNodes"][0]["graphVertexPresent"])
        self.assertEqual(r["relationMemberCount"],1)
        self.assertEqual(r["proximity"]["vertexCount"],1)
        self.assertIsNone(r["distanceM"])
        self.assertFalse(r["missionEligible"])
if __name__=="__main__":
    unittest.main()
