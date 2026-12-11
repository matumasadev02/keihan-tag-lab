import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

spec=importlib.util.spec_from_file_location("catalogue",Path(__file__).with_name("wikidata-catalogue.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class CatalogueTest(unittest.TestCase):
    def raw(self,q):
        return json.dumps({"entities":{q:{"id":q,"type":"item","lastrevid":42}}}).encode()
    def test_resume_and_tamper(self):
        batches=[["Q1"],["Q2"],["Q3"]]
        with TemporaryDirectory() as tmp:
            out=Path(tmp).resolve()
            raw=self.raw("Q1")
            receipt=m.batch_record(1,raw,batches[0],"2026-12-11T08:00:00Z",1)
            m.checkpoint(out,1,raw,receipt)
            (out/".pending-interrupted").mkdir()
            self.assertEqual(m.load_checkpoints(out,batches),{1:receipt})
            self.assertEqual(m.summarize({1:receipt},batches)["status"],"partial")
            with self.assertRaises(ValueError):
                m.checkpoint(out,1,raw,receipt)
            raw2=self.raw("Q2")
            second=m.batch_record(2,raw2,batches[1],"2026-12-11T08:01:00Z",1)
            m.checkpoint(out,2,raw2,second)
            self.assertEqual(len(m.load_checkpoints(out,batches)),2)
            (out/"batch-002"/"batch-002.json").write_bytes(raw)
            with self.assertRaises(ValueError):
                m.load_checkpoints(out,batches)
    def test_gaps_and_classification(self):
        with TemporaryDirectory() as tmp:
            out=Path(tmp).resolve()
            raw=json.dumps({"entities":{"Q3":{"missing":""}}}).encode()
            receipt=m.batch_record(3,raw,["Q3"],"2026-12-11T08:00:00Z",1)
            self.assertEqual(receipt["counts"],{"missing":1})
            m.checkpoint(out,3,raw,receipt)
            with self.assertRaises(ValueError):
                m.load_checkpoints(out,[["Q1"],["Q2"],["Q3"]])
            with self.assertRaises(ValueError):
                m.verify_batch(raw,{**receipt,"sha256":"0"*64},3,["Q3"])
    def test_pilot_import(self):
        batches=[["Q1"],["Q2"],["Q3"]]
        with TemporaryDirectory() as tmp:
            pd=Path(tmp).resolve()
            se={"sqliteSha256":"1"*64,"reportSha256":"2"*64}
            expected=dict(head="a"*40,searchSha256=se["sqliteSha256"],qidCount=3,
                          plannedBatches=3,fetchedBatches=2,requestedQids=2,status="pilot-only",
                          missionEligible=False,elapsedSeconds=10.234)
            plan=dict(schema="phase5-wikidata-plan-v1",head=expected["head"],
                      searchSha256=se["sqliteSha256"],searchReportSha256=se["reportSha256"],
                      endpoint=m.pilot.ENDPOINT,batchSize=m.pilot.BATCH_SIZE,
                      missionEligible=False,qidCount=3,batches=batches)
            m.pilot.write_json(pd/"plan.json",plan)
            expected["planSha256"]=m.stage.file_hash(pd/"plan.json")
            records=[]
            for i,q in enumerate(("Q1","Q2"),1):
                raw=self.raw(q)
                record=m.batch_record(i,raw,[q],"2026-12-11T08:00:00Z",1)
                (pd/record["file"]).write_bytes(raw)
                records.append(record)
            m.pilot.write_json(pd/"pilot-report.json",{**expected,"schema":"phase5-wikidata-pilot-v1","batches":records})
            imported,_=m.import_pilot(pd,batches,expected,se)
            self.assertEqual([x[1] for x in imported],records)
            (pd/"batch-001.json").write_bytes(b"{}")
            with self.assertRaises(ValueError):
                m.import_pilot(pd,batches,expected,se)

if __name__=="__main__":
    unittest.main()
