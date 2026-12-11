import assert from 'node:assert/strict';
import {runFourConditionCapture} from './four-condition-capture.mjs';
import {proposeVerifiedVisit} from '../phase5-missions/verified-m2-pipeline.mjs';
import {initialSub,subStep} from '../../engine/phase4-baseline/sub-admission.mjs';
const r=runFourConditionCapture();
assert.deepEqual(runFourConditionCapture(),r);
assert.equal(r.rows.length,4);
let captures=0,beliefActions=0;
for(const row of r.rows){
 assert.equal(row.trials.length,4);
 for(const t of row.trials){
   const result=t.match.result;
   if(t.captures.state==='normal'){
     assert.equal(result.innings.length,2);assert.equal(result.ledger.settlements.length,2);
     captures+=t.captures.value;
     for(const i of result.innings){
       const [sn,sd]=i.score.runner.split('/').map(Number),[hn,hd]=i.score.hunter.split('/').map(Number);
       assert.equal(sn*i.T,sd*i.L);assert.equal(hn*i.T,hd*(i.T-i.L));
       for(const m of i.main){
         if(m.start>=i.terminal)assert.equal(m.result,null);
         else if(m.result?.status==='achieved')assert.ok(m.result.t<i.terminal&&m.result.t>m.start&&m.result.t<m.deadline);
       }
     }
   }else assert.equal(t.survival.value,null);
   for(const i of result.boardInnings){
     beliefActions+=i.researchActions.length;
     assert.ok(i.mainNotices.every(n=>n.tick<i.events.at(-1).at&&n.attributes.length===0));
   }
 }
}
assert.ok(captures>0);assert.ok(beliefActions>0);
// Deadline-only arrival must be rejected by the strict engine-facing path.
const stations=['a','b','c','d'];
const board={kind:'synthetic-board-input',input:{horizon:12,stations,trips:[],walks:[{linkId:'ab',fromStationId:'a',toStationId:'b',duration:5}],buffers:{initial:0,walk:1,samePlatform:1,differentPlatform:1}},competitionStations:stations};
const p={board,at:0,deadline:5,cap:12,slot:0,seed:42,method:'M2a',weights:[1,1,1],targetDifficulty:500,initialStations:['a'],
 inningId:'i1',runner:'A',regions:{west:['a','b'],east:['c','d']},frames:[],pois:[],templates:[{id:'b',kind:'visit-any',stationIds:['b']}]};
assert.ok(proposeVerifiedVisit(p).publicOutput.proposal);
assert.equal(proposeVerifiedVisit({...p,strictInterior:true}).publicOutput.proposal,null);
// Existing synchronous sub fixture: only confirmed non-player interruption
// waives the matching offer's wait, not an undetermined/player interruption.
for(const attribution of ['non-player','undetermined','player']){
 let state=initialSub({inning:'i1',runner:'A',waitSeconds:6});
 const step=(at,kind,generation,actor,extra={})=>{
   const v=subStep(state,{at,command:{kind,generation,actor,...extra},feasible:true,cap:12});state=v.state;return v;
 };
 assert.ok(step(1,'request','g1','A').accepted);
 assert.ok(step(2,'offer','g1','S').accepted);
 assert.ok(step(3,'accept','g1','A').accepted);
 assert.ok(step(4,'sub-interrupt','g1','S',{attribution}).accepted);
 assert.equal(state.offers[0].waived,attribution==='non-player');
 assert.equal(step(5,'request','g2','A').accepted,attribution==='non-player');
}
const diagnostics=r.rows.flatMap(row=>row.trials.filter(t=>t.achieved.state!=='normal').map(t=>({condition:row.id,seed:t.match.scenario.seed,kind:t.match.result.kind,reason:t.match.result.reason,timeline:t.match.result.timeline,innings:t.match.result.boardInnings.map(i=>({inning:i.inning,start:i.start,terminal:i.events.at(-1),proposal:i.researchProposalTrace,records:i.records}))})));
assert.equal(diagnostics.length,1);
assert.equal(diagnostics[0].condition,'fixed-baseline');
assert.equal(diagnostics[0].seed,100024);
assert.equal(diagnostics[0].reason,'timing-outside-bridge');
assert.equal(diagnostics[0].innings[0].records[0].occurredAt,13);
assert.equal(diagnostics[0].innings[0].records[0].receivedAt,14);
assert.deepEqual(diagnostics[0].innings[0].terminal,{at:14,kind:'cap'});
console.log('FOUR_CONDITION_NONNORMAL '+JSON.stringify(diagnostics));
for(const row of r.rows)for(const t of row.trials)for(const i of t.match.result.boardInnings){
 const issue=i.start+3;
 if(i.records.some(x=>x.occurredAt<=issue&&((x.payload.classification==='eligible'&&x.receivedAt>issue)||x.payload.classification==='hold'))&&i.researchProposalTrace){
   assert.equal(i.researchProposalTrace.proposal,null);
   assert.equal(i.researchProposalTrace.internalStatus,'continuity-unconfirmed');
 }
}
console.log('FOUR_CONDITION_CAPTURE_SUMMARY '+JSON.stringify(r.summaries.map(s=>({id:s.id,normalMatches:s.normalMatches,issued:s.issued,totals:s.totals,completePairs:s.paired.survival.completePairs,survivalDifference:s.paired.survival.meanDifference,captureDifference:s.paired.captures.meanDifference}))));
