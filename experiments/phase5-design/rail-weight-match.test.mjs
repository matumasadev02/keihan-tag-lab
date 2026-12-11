import assert from 'node:assert/strict';
import {runRailWeightMatch} from './rail-weight-match.mjs';
const r=runRailWeightMatch();assert.deepEqual(runRailWeightMatch(),r);assert.equal(r.rows.length,8);
for(const row of r.rows){
 assert.equal(row.trials.length,4);
 for(const t of row.trials){
   if(row.encounter==='denied')assert.equal(t.match.result.kind,'normal');
   if(t.achieved.state==='normal'){assert.ok(t.achieved.value<=t.issued.value);assert.equal(t.match.result.innings.length,2);}
   else for(const k of ['issued','achieved','survival','captures'])assert.equal(t[k].value,null);
 }
}
console.log('RAIL_WEIGHT_MATCH '+JSON.stringify(r.summaries.map(s=>({encounter:s.encounter,hunterMode:s.hunterMode,weightId:s.weightId,normal:s.normalMatches,totals:s.totals,pairs:s.paired.achieved.completePairs,achievementDifference:s.paired.achieved.meanDifference,survivalDifference:s.paired.survival.meanDifference,nonnormal:s.nonnormal}))));
