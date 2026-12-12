import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("obs",Path(__file__).with_name("observation-point-probes.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class ObservationTest(unittest.TestCase):
    def test_geometry(self):
        self.assertTrue(m.conflict((0,0),(2,0),[(1,-1),(1,1)],False))
        self.assertFalse(m.conflict((0,0),(2,0),[(1,1),(2,1)],False))
        ring=[(0,0),(2,0),(2,2),(0,2),(0,0)]
        self.assertTrue(m.conflict((.5,.5),(1,1),ring,True))
        self.assertFalse(m.conflict((3,3),(4,4),ring,True))
    def test_tags(self):
        self.assertTrue(m.landmark({"name":"x","tourism":"artwork"}))
        self.assertFalse(m.landmark({"name":"x","tourism":"artwork","amenity":"parking_entrance"}))
        self.assertFalse(m.landmark({"name":"x","historic":"memorial","access":"private"}))
        self.assertTrue(m.obstacle({"barrier":"wall"}))
        self.assertTrue(m.obstacle({"building":"yes"}))
        self.assertFalse(m.obstacle({"highway":"footway"}))
if __name__=="__main__":
    unittest.main()
