import importlib.util
from pathlib import Path
import sqlite3
import unittest

spec=importlib.util.spec_from_file_location("identity",Path(__file__).with_name("poi-identity-links.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class IdentityTest(unittest.TestCase):
    def test_state_validation(self):
        row={"qid":"Q1","status":"response-present-unverified","missionEligible":False}
        self.assertEqual(m.attr_states([row]),{"Q1":"response-present-unverified"})
        with self.assertRaises(ValueError):
            m.attr_states([row,row])
        with self.assertRaises(ValueError):
            m.attr_states([{**row,"missionEligible":True}])
    def test_links(self):
        src,dst,legacy=sqlite3.connect(":memory:"),sqlite3.connect(":memory:"),sqlite3.connect(":memory:")
        try:
            m.stage.init_db(src)
            m.stage.ingest(src,[
                "n1 Ttourism=artwork,wikidata=Q1 x135.5 y34.9",
                "n2 Twikidata=Q2 x135.6 y34.9",
                "n3 Ttourism=artwork,wikidata=invalid x135.5 y34.9",
                "w1 Tleisure=park,wikidata=Q1 Nn1,n2",
                "w4 Tleisure=park,wikidata=Q3 Nn1,n2",
                "r1 Ttype=multipolygon,leisure=park,wikidata=Q1 Mw1@outer,w4@outer,n3@",
                "r2 Ttype=site,tourism=attraction Mn1@"
            ],(135,34,136,36))
            states={"Q1":"response-present-unverified","Q2":"missing","Q3":"identity-mismatch"}
            profile={}
            result=m.build(src,dst,states,profile=profile)
            self.assertEqual(result,m.build(src,legacy,states,legacy=True))
            for table,order in (("osm_qid_link","kind,osm_id"),("qid_group","qid"),("poi_member_link","relation_id,ordinal")):
                sql=f"SELECT * FROM {table} ORDER BY {order}"
                self.assertEqual(dst.execute(sql).fetchall(),legacy.execute(sql).fetchall())
            self.assertEqual(profile["queryVariant"],"indexed-exists")
            self.assertEqual(set(profile["queryPlans"]),{"qid","member"})
            self.assertEqual(result["uniqueQids"],3)
            self.assertEqual(result["validQidObjects"],5)
            self.assertEqual(result["invalidQidObjects"],1)
            self.assertEqual(result["groupCounts"],{"multiple-source-objects":1,"multiple-poi-candidates":1,
                "multiple-osm-kinds":1,"single-source-object":2})
            self.assertEqual(result["directPoiMemberOverlapCounts"],{"same-tagged-qid":1,
                "different-tagged-qids":1,"qid-evidence-incomplete":2})
            self.assertEqual(dst.execute("SELECT kind,osm_id FROM osm_qid_link WHERE qid='Q1' ORDER BY kind").fetchall(),[("n",1),("r",1),("w",1)])
            self.assertEqual(dst.execute("SELECT source_count,poi_count,kind_count FROM qid_group WHERE qid='Q1'").fetchone(),(3,3,3))
            self.assertEqual(dst.execute("SELECT inside_node FROM osm_qid_link WHERE kind='w' AND osm_id=1").fetchone(),(None,))
            self.assertEqual(dst.execute("SELECT count(*) FROM osm_qid_link WHERE mission_eligible!=0").fetchone()[0],0)
        finally:
            src.close()
            dst.close()
            legacy.close()
if __name__=="__main__":
    unittest.main()
