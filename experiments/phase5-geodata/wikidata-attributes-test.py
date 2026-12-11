import importlib.util
import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

spec=importlib.util.spec_from_file_location("attributes",Path(__file__).with_name("wikidata-attributes.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def claim(p,q,rank="normal"):
    return dict(id="synthetic",rank=rank,mainsnak=dict(property=p,snaktype="value",
        datatype="wikibase-item",datavalue=dict(type="wikibase-entityid",
        value={"entity-type":"item","id":q,"numeric-id":int(q[1:])})))


class AttributeTest(unittest.TestCase):
    def test_claims(self):
        c=claim("P31","Q2","deprecated")
        self.assertEqual(m.claim_candidate("P31",c)["rank"],"deprecated")
        self.assertEqual(m.claim_candidate("P31",c)["targetQid"],"Q2")
        self.assertIsNone(m.claim_candidate("P180",c)["targetQid"])
        c["mainsnak"]["datavalue"]["value"]["numeric-id"]=3
        self.assertIsNone(m.claim_candidate("P31",c)["targetQid"])
        c["mainsnak"]["snaktype"]="novalue"
        self.assertEqual(m.claim_candidate("P31",c)["status"],"novalue")
    def test_language_and_exception(self):
        e={"labels":{"ja":{"language":"ja","value":"像"},"en":{"language":"fr","value":"wrong"}},
           "aliases":{"ja":[{"language":"ja","value":"別名"}]}}
        self.assertEqual(m.language_values(e)["labels"],{"ja":"像"})
        self.assertEqual(m.language_values(e)["aliases"]["ja"],["別名"])
        row=m.extract_entity({"qid":"Q1","status":"identity-mismatch","revision":None},
            {"id":"Q2","claims":{"P31":[claim("P31","Q3")]}},1,{"sha256":"x","retrievedAt":"t"})
        self.assertEqual(row["returnedId"],"Q2")
        self.assertNotIn("properties",row)
    def test_verified_rows(self):
        with TemporaryDirectory() as tmp:
            out=Path(tmp).resolve()
            batches=[["Q1","Q2","Q3"]]
            raw=json.dumps({"entities":{
                "Q1":{"id":"Q1","type":"item","lastrevid":42,
                      "claims":{"P31":[claim("P31","Q1"),claim("P31","Q99")]}},
                "Q2":{"id":"Q5","type":"item","lastrevid":43},
                "Q3":{"missing":""}}}).encode()
            rec=m.catalogue.batch_record(1,raw,batches[0],"2026-12-11T09:00:00Z",1)
            m.catalogue.checkpoint(out,1,raw,rec)
            completed=m.catalogue.load_checkpoints(out,batches)
            stream=io.StringIO()
            result=m.write_rows(out,batches,completed,stream)
            self.assertEqual(result["entityStatusCounts"],{"response-present-unverified":1,"identity-mismatch":1,"missing":1})
            self.assertEqual(result["directTargetOccurrences"],{"present":1,"not-present":1})
            rows=[json.loads(s) for s in stream.getvalue().splitlines()]
            self.assertEqual(len(rows),3)
            self.assertTrue(all(row["missionEligible"] is False for row in rows))
            self.assertNotIn("properties",rows[2])
            (out/"batch-001"/"batch-001.json").write_bytes(raw+b" ")
            with self.assertRaises(ValueError):
                m.write_rows(out,batches,completed,io.StringIO())

if __name__=="__main__":unittest.main()
