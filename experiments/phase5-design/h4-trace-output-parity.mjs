// Development only. Run once for each condition index 0..3.
// node experiments/phase5-design/h4-trace-output-parity.mjs 0
import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {conditions,planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {startPairs} from './ordinary-public-positive-pairs.mjs';
assert(process.argv.length===3 && /^[0-3]$/.test(process.argv[2]),'expected one condition index 0..3');
for(const teamCount of [2,3]){
 const g=planGroups().find(x=>x.profile==='reference'&&x.teamCount===teamCount&&x.seed===100054);
 const c=conditions[Number(process.argv[2])];
 const s=settingsForCondition(g,c);
 const starts=startPairs(s)[0];
 assert.equal(starts.length,2);
 assert.notEqual(starts[0],starts[1]);
 for(const runner of starts){
   const run=trace=>createBoardMatch({...s,starts:{...s.starts,runner},researchLoop:{...s.researchLoop,initialStations:starts}})({
     teamCount,seed:g.seed,encounter:'denied',researchControls:g.controls,...(trace?{h4Trace:true}:{})});
   const {h4Trace,...rest}=run(true);
   assert.equal(rest.result.kind,'normal');
   const expected=Array.from({length:teamCount},(_,i)=>'i'+(i+1));
   for(const rows of [rest.result.innings,rest.result.boardInnings,h4Trace]){
     assert.deepEqual(rows.map(row=>row.inning),expected,'missing or reordered inning');
   }
   assert.equal(h4Trace.some(t=>t.decisions.some(d=>d.beliefAudit)),c.hunterMode==='belief');
   assert.deepEqual(rest,run(false));
 }
 console.log(teamCount,c.catalogueMode,c.hunterMode,starts.length,'identical');
}
