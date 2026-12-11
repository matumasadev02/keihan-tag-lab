import assert from 'node:assert/strict';
import {runRailCapture} from './rail-capture-comparison.mjs';
const r=runRailCapture();
assert.deepEqual(runRailCapture(),r);
assert.equal(r.rows.length,4);
let captures=0,rail=0,actions=0;
for(const row of r.rows){
 assert.equal(row.trials.length,4);
 for(const t of row.trials){
   const result=t.match.result;
   if(t.captures.state==='normal'){
     assert.equal(result.innings.length,2);captures+=t.captures.value;
     assert.equal(result.ledger.settlements.length,2);
     for(const i of result.innings){
       const [sn,sd]=i.score.runner.split('/').map(Number),[hn,hd]=i.score.hunter.split('/').map(Number);
       assert.equal(sn*i.T,sd*i.L);assert.equal(hn*i.T,hd*(i.T-i.L));
       for(const m of i.main)if(m.result?.status==='achieved')assert.ok(m.result.t>m.start&&m.result.t<m.deadline&&m.result.t<i.terminal);
     }
   }else for(const k of ['issued','achieved','survival','captures'])assert.equal(t[k].value,null);
   for(const i of result.boardInnings){
     const issue=i.start+r.settings.researchLoop.issueOffset;
     if(i.records.some(x=>x.occurredAt<=issue&&(x.payload.classification==='hold'||x.payload.classification==='eligible'&&x.receivedAt>issue))&&i.researchProposalTrace)
       assert.equal(i.researchProposalTrace.proposal,null);
     assert.ok(i.mainNotices.every(n=>n.tick<i.events.at(-1).at&&n.attributes.length===0));
     rail+=i.events.filter(e=>e.kind==='action'&&e.position.mode==='on-train').length;
     actions+=i.researchActions.length;
   }
 }
}
assert.ok(captures>0);assert.ok(rail>0);assert.ok(actions>0);
console.log('RAIL_CAPTURE_SUMMARY '+JSON.stringify(r.summaries.map(s=>({id:s.id,normalMatches:s.normalMatches,totals:s.totals,railActions:s.railActions,completePairs:s.paired.survival.completePairs,survivalDifference:s.paired.survival.meanDifference,captureDifference:s.paired.captures.meanDifference,nonnormal:s.nonnormal}))));
