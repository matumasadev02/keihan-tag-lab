import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("p",Path(__file__).with_name("frontier-fetch-preflight.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class PreflightTest(unittest.TestCase):
    def test_bound_and_identity(self):
        f=[dict(qid=f"Q{i}",status="not-requested",rootCount=1,minP279Depth=0,missionEligible=False) for i in range(100,150)]
        r=[dict(x,poiRootCount=1,poiMinP279Depth=0) for x in f]
        pe=dict(reportSha256="p",outputSha256="r",license="ODbL-1.0",attributeSourceLicense="CC0-1.0",attribution="OSM",budgetComparisons={"poiRoots":[{"budget":50,"poiRootFrontierPairsSelected":50}]})
        he=dict(files={"frontier.jsonl":{"sha256":"f"}},initialAttributeSha256="i",additionalAttributeSha256="a")
        c=dict(schema="phase5-poi-frontier-candidate-plan-v1",priorityReportSha256="p",priorityOutputSha256="r",frontierSha256="f",initialAttributeSha256="i",additionalAttributeSha256="a",status="offline-candidates-only",sourceLicense="ODbL-1.0",attributeSourceLicense="CC0-1.0",attribution="OSM",fetchAuthorized=False,missionEligible=False,budget=50,candidates=r,pairCount=50)
        self.assertEqual(len(m.prepare(c,r,f,set(),pe,he)[0]),50)
        for bad in (dict(c,fetchAuthorized=True),dict(c,candidates=r[::-1]),dict(c,budget=201),dict(c,pairCount=49)):
            with self.assertRaises(ValueError):
                m.prepare(bad,r,f,set(),pe,he)
        with self.assertRaises(ValueError):
            m.prepare(c,r,f,{"Q100"},pe,he)
if __name__=="__main__":
    unittest.main()
