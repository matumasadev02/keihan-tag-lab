import importlib.util
from pathlib import Path
import sqlite3
import tempfile
import unittest

spec=importlib.util.spec_from_file_location("rebuild",Path(__file__).with_name("f-fixed-input-rebuild.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class Tests(unittest.TestCase):
    def test_logical_signature(self):
        with tempfile.TemporaryDirectory() as d:
            a,b=Path(d)/"a.sqlite",Path(d)/"b.sqlite"
            for i,p in enumerate((a,b)):
                with sqlite3.connect(p) as db:
                    db.executescript("CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT); CREATE TABLE candidate(id INTEGER PRIMARY KEY, name TEXT);")
                    db.execute("INSERT INTO metadata VALUES ('head',?)",(str(i),))
                    db.execute("INSERT INTO metadata VALUES ('source','fixed')")
                    db.executemany("INSERT INTO candidate VALUES (?,?)",[(1,"a"),(2,"b")][::1 if i==0 else -1])
            self.assertEqual(m.signature(a),m.signature(b))
            with sqlite3.connect(b) as db: db.execute("UPDATE candidate SET name='c' WHERE id=2")
            self.assertNotEqual(m.signature(a),m.signature(b))
    def test_virtual_table_signature(self):
        with tempfile.TemporaryDirectory() as d:
            a,b=Path(d)/"a.sqlite",Path(d)/"b.sqlite"
            for i,p in enumerate((a,b)):
                with sqlite3.connect(p) as db:
                    db.execute("CREATE VIRTUAL TABLE bounds USING rtree_i32(id,minx,maxx,miny,maxy)")
                    db.executemany("INSERT INTO bounds VALUES (?,?,?,?,?)",[(1,1,2,3,4),(2,5,6,7,8)][::1 if i==0 else -1])
            left=m.signature(a)
            self.assertEqual(set(left["tables"]),{"bounds"})
            self.assertEqual(left,m.signature(b))
            with sqlite3.connect(b) as db: db.execute("UPDATE bounds SET maxx=9 WHERE id=2")
            self.assertNotEqual(left,m.signature(b))
if __name__=="__main__": unittest.main()
