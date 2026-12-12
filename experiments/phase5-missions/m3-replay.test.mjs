import assert from 'node:assert/strict';
import {replayM3,makeReplayRequest} from './m3-replay.mjs';
import {proposeVerifiedVisit} from './verified-m2-pipeline.mjs';
const stations=['a','b','c','d'];
const board={kind:'synthetic-board-input',input:{horizon:20,stations,trips:[],walks:[{linkId:'ac',fromStationId:'a',toStationId:'c',duration:2},{linkId:'bc',fromStationId:'b',toStationId:'c',duration:3}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}},competitionStations:stations};
const templates=[{id:'bad',kind:'visit-any',stationIds:['d']},{id:'visit',kind:'visit-any',stationIds:['c']}];
const base={board,at:0,deadline:4,cap:12,slot:0,seed:42,method:'M2a',weights:[1,1,1],targetDifficulty:500,
 initialStations:['a','b'],inningId:'i1',runner:'A',regions:{west:['a','b'],east:['c','d']},frames:[],pois:[],templates};
const ok=ids=>({status:'ok',text:JSON.stringify({candidateIds:ids})});
const control=proposeVerifiedVisit(base);
assert.deepEqual(makeReplayRequest({...base,privateActualStation:'secret',privateSub:'secret'}),{schema:'phase5-m3-replay-v1',slot:0,at:0,deadline:4,candidateIds:['bad','visit']});
assert.deepEqual(replayM3(base,ok(['visit'])).result.publicOutput,control.publicOutput);
for(const ids of [[],['bad']]){
 const r=replayM3(base,ok(ids));
 assert.equal(r.replayStatus,'accepted');assert.equal(r.result.publicOutput.proposal,null);
 assert.equal(r.result.nextSeed,control.nextSeed);
}
for(const response of [ok(['unknown']),ok(['visit','visit']),{status:'ok',text:'not JSON'},
 {status:'ok',text:' '.repeat(4097)},{status:'ok',text:'{"candidateIds":["visit"],"secret":"x"}'},
 {status:'unavailable',text:null},{status:'cost-limit',text:null}]){
 const r=replayM3(base,response);assert.notEqual(r.replayStatus,'accepted');assert.deepEqual(r.result,control);
}
const budget=replayM3({...base,maxStates:1},ok(['visit']));
assert.equal(budget.result.internalStatus,'budget-exhausted');assert.equal(budget.result.publicOutput.proposal,null);
for(const response of [ok(['visit']),ok(['bad']),{status:'unavailable',text:null}]){
 assert.deepEqual(replayM3({...base,privateActualStation:'a',privateSub:'one'},response),
 replayM3({...base,privateActualStation:'b',privateSub:'two'},response));
}
assert.deepEqual(replayM3(base,ok(['visit','bad'])),replayM3(base,ok(['bad','visit'])));
console.log('M3 offline replay and common-verifier checks passed');
