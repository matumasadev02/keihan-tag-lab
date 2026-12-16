import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location("uji",Path(__file__).with_name("f-uji-bounded-observations.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class Tests(unittest.TestCase):
    def test_selection_fixed_prefix(self):
        candidates=[("n",i,{"name":str(i),"tourism":"artwork"},{"lon":135,"lat":35}) for i in range(15)]
        with patch.object(m.geo,"near_points",return_value=iter(candidates)):
            rows,total=m.select(None,{"lng":135,"lat":35},{0,2})
        self.assertEqual(total,13)
        self.assertEqual([r[0] for r in rows],[1,*range(3,12)])
    def test_prior_negative_retained(self):
        old={"selected":[{"poiNodeId":1}],"pairs":[{"poiNodeId":1,"startNodeId":2,"observationNodeId":3,"roundTripResearchPath":False}]}
        m.previous_matches(old,[*old["selected"],{"poiNodeId":4}],old["pairs"])
        with self.assertRaises(ValueError):m.previous_matches(old,old["selected"],[])
        with self.assertRaises(ValueError):m.previous_matches(old,[{"poiNodeId":2}],old["pairs"])
if __name__=="__main__":unittest.main()
