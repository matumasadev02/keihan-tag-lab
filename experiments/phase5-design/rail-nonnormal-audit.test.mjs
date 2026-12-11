import assert from 'node:assert/strict';
import {runRailCapture} from './rail-capture-comparison.mjs';
import {runRailThreeTeam} from './rail-three-team.mjs';
// Inspect the original four unresolved trials without altering their status.
const rows=[];
for(const [teams,r] of [[2,runRailCapture()],[3,runRailThreeTeam({encounter:'verified'})]]){
 for(const row of r.rows)for(const t of row.trials){
   if(t.achieved.state==='normal')continue;
   const result=t.match.result,inning=result.boardInnings.at(-1),bound=Math.min(inning.start+r.settings.clock.T,r.settings.clock.deadline);
   const records=inning.records.filter(e=>e.occurredAt<inning.start||e.occurredAt>=bound||e.receivedAt>=bound||e.receivedAt-e.occurredAt>r.settings.clock.W);
   assert.equal(result.reason,'timing-outside-bridge');assert.ok(records.length);
   assert.equal(t.achieved.value,null);assert.equal(t.survival.value,null);
   rows.push({teams,condition:row.id,seed:t.match.scenario.seed,inning:inning.inning,start:inning.start,bound,terminal:inning.events.at(-1),records:records.map(e=>({occurredAt:e.occurredAt,receivedAt:e.receivedAt,classification:e.payload.classification}))});
 }
}
assert.equal(rows.length,4);
console.log('RAIL_NONNORMAL_AUDIT '+JSON.stringify(rows));
