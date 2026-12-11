import importlib.util
from pathlib import Path
import sqlite3
import unittest
from tempfile import TemporaryDirectory

spec = importlib.util.spec_from_file_location("stage_osm", Path(__file__).with_name("stage-osm.py"))
stage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage)


class StageTest(unittest.TestCase):
    def test_parse(self):
        k, oid, tags, body = stage.parse_opl("n1 v1 dV c0 t i0 u Tname=坂本%20%龍馬%2c%像,amenity=bench x135.5 y34.9\n")
        self.assertEqual((k,oid,body),("n",1,(135.5,34.9)))
        self.assertEqual(tags["name"],"坂本 龍馬,像")
        self.assertEqual(stage.decode("%25%"),"%")
        self.assertEqual(stage.parse_opl("r3 Ttype=route Mn1@stop,w2@foo%40%bar,r4@")[3],
                         [("n",1,"stop"),("w",2,"foo@bar"),("r",4,"")])
        for line in ["n1 T xnan y0","n1 Tname=%oops x0 y0","n1 Ta=b,a=c x0 y0","w1 Nn0 T",
                     "r1 T Mx1@", "n1 dD T x0 y0"]:
            with self.assertRaises((ValueError,KeyError)):
                stage.parse_opl(line)

    def test_path_guards(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            a, b = root/"a", root/"b"
            a.mkdir()
            b.mkdir()
            stage.separate(a,b)
            for x,y in [(a,a),(a,a/"child"),(a/"child",a)]:
                with self.assertRaises(ValueError):
                    stage.separate(x,y)
            (a/"file").write_text("fixture",encoding="utf-8")
            self.assertEqual(stage.read_regular(a,"file"),a/"file")
            (a/"alias").symlink_to(a/"file")
            with self.assertRaises(ValueError):
                stage.read_regular(a,"alias")

    def test_stage(self):
        db = sqlite3.connect(":memory:")
        try:
            stage.init_db(db)
            rows = ["n1 Ttourism=artwork,artwork_type=statue x135.5 y34.9",
                    "n2 T x136 y34.9",
                    "w1 Thighway=footway Nn1,n2",
                    "r1 Ttype=multipolygon,tourism=artwork Mw1@outer,w99@inner",
                    "r2 Ttype=route,route=train Mn2@stop,r1@,n99@stop,r99@,n99@stop",
                    "r3 Ttype=restriction Mw1@from,n1@via,w1@to"]
            counts = stage.ingest(db,rows,(135.4,34.6,135.8,35.1))
            self.assertEqual(counts,dict(nodes=2,ways=1,relations=3))
            s = stage.summarize(db)
            self.assertEqual(s["directMissing"],dict(n=2,w=1,r=1))
            self.assertEqual(s["poiCandidateObjects"],dict(n=1,w=0,r=1))
            self.assertEqual(s["nodesOutsideBoundary"],1)
            self.assertEqual(sum(g["incomplete"] for g in s["relationGroups"]),2)
            self.assertEqual(db.execute("SELECT DISTINCT mission_eligible FROM poi_candidate").fetchall(),[(0,)])
            self.assertEqual(db.execute("SELECT node_refs_json FROM way").fetchone(),("[1,2]",))
        finally:
            db.close()


if __name__ == "__main__":
    unittest.main()
