import subprocess
import tempfile
import unittest
from pathlib import Path

from development_receipt import inspect, inventory


class Receipt(unittest.TestCase):
    def test_full_to_partial(self):
        # Temporary schema fixtures only. Never written into an evidence directory.
        make = """
        import {writeFileSync} from 'node:fs';
        import {join} from 'node:path';
        import {planGroups,protocolHash} from './phase5-b-pilot.mjs';
        import {schema,summarizeMatch} from './phase5-b-evidence-dev.mjs';
        const origin={commit:'0'.repeat(40),node:'v22.14.0',platform:'linux',arch:'x64',protocolHash};
        const save=(name,data)=>writeFileSync(join(process.argv[1],name),JSON.stringify(data)+'\\n',{flag:'wx'});
        save('DEVELOPMENT-EVIDENCE.marker',{schema,origin});
        for(const group of planGroups()){
          const {seed,teamCount,controls:researchControls}=group;
          const teams=[...'ABC'].slice(0,teamCount),zero=Object.fromEntries(teams.map(t=>[t,0]));
          const innings=teams.map((runner,i)=>({inning:'i'+(i+1),runner,hunters:teams.filter(t=>t!==runner),
            main:[],terminal:1800,L:1800,T:1800,reason:'cap',allocation:zero,score:{hunter:'0/1800'}}));
          const cases=group.conditions.map(condition=>{
            const match={scenario:{seed,teamCount,researchControls,encounter:'verified'},
              manifest:{stationCount:59,clock:{T:1800},sourceHashes:{fixture:true},
                researchLoop:{...condition,predictionAuditMode:true}},
              result:{kind:'normal',reason:'test',timeline:[],innings,hunterTotals:zero,scoreUnitDenominator:3600,
                boardInnings:innings.map(({inning})=>({inning,researchActions:[],runnerAvoidanceActions:[]}))}};
            return {condition,match,summary:summarizeMatch(group,condition,match,0,0)};
          });
          save(group.id+'.json',{schema,origin,group,cases,synthetic:false,authorization:false,finalLocked:true});
        }
        """
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(["node", "--input-type=module", "-e", make, tmp], check=True,
                           cwd=Path(__file__).resolve().parent)
            full = inspect(root, "0"*40)
            self.assertEqual(full["matches"], 256)
            self.assertEqual(full["statistics"]["completeSeedBlocks"], 8)
            self.assertEqual(full["unverified"]["independentLegality"], 256)
            self.assertIn("prediction-unevaluated", full["reasons"])
            self.assertEqual(full["decision"], "hold")
            self.assertFalse(full["authorization"])
            self.assertTrue(full["finalLocked"])
            with self.assertRaisesRegex(ValueError, "unexpected origin"):
                inspect(root, "1"*40)
            path = next(root.glob("*.json"))
            path.unlink()
            partial = inspect(root, "0"*40)
            self.assertFalse(partial["inventoryComplete"])
            self.assertEqual(partial["statistics"]["missing"], [path.stem])
            self.assertIsNone(partial["statistics"]["pooled"][0]["ci95"])
            path.write_bytes(b"{}")
            with self.assertRaises(subprocess.CalledProcessError):
                inspect(root, "0"*40)
            (root/"incomplete.lock").mkdir()
            with self.assertRaises(ValueError):
                inventory(root)
