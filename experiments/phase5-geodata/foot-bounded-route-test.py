import importlib.util
from pathlib import Path
import sqlite3
import unittest

spec=importlib.util.spec_from_file_location("routing",Path(__file__).with_name("foot-bounded-route.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class RouteTest(unittest.TestCase):
    def test_route(self):
        db=sqlite3.connect(":memory:")
        try:
            m.foot.init(db)
            db.executemany("INSERT INTO vertex VALUES (?,0,0)",[(i,) for i in range(1,6)])
            db.executemany("INSERT INTO way_classification VALUES (?,'default-foot-trial')",[(i,) for i in (10,11,12,13)])
            db.executemany("INSERT INTO edge VALUES (?,?,?,?,?,0)",[(10,0,1,2,2),(11,0,2,3,2),(12,0,1,3,9),(13,0,3,4,1)])
            r=m.route(db,1,3,set(),set())
            self.assertEqual(r["nodeIds"],[1,2,3])
            self.assertEqual(r["distanceM"],4)
            self.assertEqual(m.route(db,3,1,{11},set())["nodeIds"],[3,1])
            self.assertEqual(m.route(db,1,3,set(),{2})["distanceM"],9)
            self.assertEqual(m.route(db,1,3,{10,12},set())["status"],"no-path-in-filtered-graph")
            self.assertEqual(m.route(db,1,3,set(),set(),max_distance=3)["status"],"distance-limit")
            self.assertEqual(m.route(db,1,3,set(),set(),max_visits=1)["status"],"visit-limit")
            self.assertEqual(m.route(db,1,3,set(),{3})["status"],"endpoint-excluded-by-restriction")
            self.assertEqual(m.route(db,1,6,set(),set())["status"],"endpoint-not-in-graph")
            self.assertEqual(m.route(db,1,5,set(),set())["status"],"no-path-in-filtered-graph")
            self.assertEqual(m.route(db,1,1,set(),set())["distanceM"],0)
        finally:
            db.close()

    def test_restrictions(self):
        db=sqlite3.connect(":memory:")
        try:
            m.stage.init_db(db)
            db.execute("INSERT INTO relation VALUES (1,'restriction',NULL,'{}')")
            db.executemany("INSERT INTO relation_member VALUES (?,?,?,?,?)",[(1,0,"w",10,"from"),(1,1,"n",2,"via"),(1,2,"r",3,"via")])
            self.assertEqual(m.restriction_members(db),({10},{2},{3}))
        finally:
            db.close()

if __name__=="__main__":
    unittest.main()
