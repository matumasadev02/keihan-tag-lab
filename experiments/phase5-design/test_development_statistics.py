import json
import subprocess
import unittest
from pathlib import Path

from audit_development_statistics import calculate, compare


class Statistics(unittest.TestCase):
    def test_cross_language(self):
        # Artificial summaries only. No stored evidence, engine or final runs.
        script = """
        import {fromIndex} from './development-statistics-bridge.mjs';
        import {plan,metricsFromRow} from './phase5-b-batch.mjs';
        import {protocolHash} from './phase5-b-pilot.mjs';
        const origin={commit:'0'.repeat(40),protocolHash,node:'v22.14.0',platform:'linux',arch:'x64'};
        const entries=plan.map(g=>{
          const teams=[...'ABC'].slice(0,g.teamCount);
          const summaries=g.conditions.map((condition,j)=>{
            const loss=j%2?(g.seed-100053)*60:0,issued=+(j>=2);
            const innings=teams.map(runner=>{
              const hunters=teams.filter(t=>t!==runner);
              return {runner,hunters,T:1800,L:1800-loss,issued,achieved:issued,
                proposalStatus:'proposed',reason:loss?'capture':'cap',score:{hunter:loss+'/1800'},
                allocation:Object.fromEntries(teams.map(t=>[t,t===hunters[0]?32*loss:0]))};
            });
            const row={condition,normal:true,kind:'normal',elapsedMs:0,maxRssKiB:0,innings,
              scoreUnitDenominator:3600,hunterTotals:Object.fromEntries(teams.map(t=>
                [t,innings.reduce((n,i)=>n+i.allocation[t],0)]))};
            return {...row,metrics:metricsFromRow(row,g)};
          });
          return {id:g.id,summaries};
        });
        const stats=fromIndex({origin,entries,missing:[]});
        const results=entries.map(e=>({id:e.id,cases:e.summaries.map(s=>({
          normal:true,metrics:s.metrics,captures:s.innings.filter(i=>i.reason==='capture').length
        }))}));
        console.log(JSON.stringify({stats,results}));
        """
        data = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", script],
                                                  cwd=Path(__file__).resolve().parent))
        rows = data["results"]
        stats = calculate(rows[::-1])
        compare(stats, data["stats"])
        self.assertEqual(stats["completeSeedBlocks"], 8)
        self.assertAlmostEqual(stats["pooled"][3]["mean"], 6)
        data["stats"]["pooled"][2]["ci9875"][0] += .001
        with self.assertRaisesRegex(ValueError, "ci9875"):
            compare(stats, data["stats"])
        missing = calculate(rows[1:])
        self.assertEqual(missing["completeSeedBlocks"], 7)
        self.assertIsNone(missing["pooled"][0]["ci95"])
        rows[0]["cases"][0]["normal"] = False
        abnormal = calculate(rows)
        self.assertEqual(abnormal["missing"], [])
        self.assertEqual(abnormal["completeSeedBlocks"], 7)
        self.assertIsNone(abnormal["pooled"][0]["ci9875"])
        with self.assertRaises(ValueError):
            calculate(rows + rows[:1])

    def test_empty_receipt(self):
        import tempfile
        from audit_b_development_evidence import PROTOCOL, SCHEMA
        from audit_development_statistics import verify

        with tempfile.TemporaryDirectory() as path:
            root = Path(path)
            marker = dict(schema=SCHEMA, origin=dict(commit="0"*40, node="v22.14.0",
                          protocolHash=PROTOCOL, platform="linux", arch="x64"))
            (root/"DEVELOPMENT-EVIDENCE.marker").write_text(json.dumps(marker))
            result = verify(root)
            self.assertEqual(result["decision"], "hold")
            self.assertEqual(len(result["missing"]), 64)
            self.assertFalse(result["authorization"])
            self.assertIsNone(result["pooled"][0]["mean"])
