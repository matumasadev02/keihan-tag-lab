import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("viewer",Path(__file__).with_name("geodata-viewer.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class ViewerTest(unittest.TestCase):
    def test_valid(self):
        args=m.near_args("station=jr_kyoto&radius=250&limit=50&keyword=%E9%BE%8D%E9%A6%AC&tag=artwork_type%3Dstatue",{"jr_kyoto"})
        self.assertEqual(args,["near","--station","jr_kyoto","--radius","250","--limit","50","--keyword=龍馬","--tag=artwork_type=statue"])
    def test_invalid(self):
        for q in ("station=other","radius=5001","limit=501","root=/tmp","station=jr_kyoto&station=other",
                  "tag=foo","keyword=%00","radius=-1","x"*2049):
            with self.subTest(q=q),self.assertRaises(ValueError):
                m.near_args(q,{"jr_kyoto"})
    def test_fixed_stations(self):
        rows=m.stations()
        self.assertEqual(len(rows),59)
        self.assertIn("jr_kyoto",{s["id"] for s in rows})
if __name__=="__main__":
    unittest.main()
