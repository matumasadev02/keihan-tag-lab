import assert from 'node:assert/strict';
import {proposeVerifiedVisit as propose} from './verified-m2-pipeline.mjs';
const stations=['a','b','c','d'];
const board={kind:'synthetic-board-input',input:{horizon:20,stations,trips:[],walks:[{linkId:'ac',fromStationId:'a',toStationId:'c',duration:2},{linkId:'bc',fromStationId:'b',toStationId:'c',duration:3}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}},competitionStations:stations};
const templates=[{id:'bad',kind:'visit-any',stationIds:['d']},{id:'visit',kind:'visit-any',stationIds:['c']}];
const base={board,at:0,deadline:4,cap:12,slot:0,seed:42,method:'M2a',weights:[1,1,1],targetDifficulty:500,
 initialStations:['a','b'],inningId:'i1',runner:'A',regions:{west:['a','b'],east:['c','d']},frames:[],pois:[],templates};
const r=propose(base);
assert.equal(r.publicOutput.proposal.templateId,'visit');
for(const method of ['M1','M2a','M2b','M2c']){
 const a=propose({...base,method});
 assert.equal(a.publicOutput.proposal.templateId,'visit');assert.equal(a.nextSeed,r.nextSeed);
 assert.deepEqual(propose({...base,method,initialStations:['b','a'],templates:[...templates].reverse(),privateActualStation:'d'}),a);
}
const none=propose({...base,templates:[templates[0]]});
assert.equal(none.publicOutput.proposal,null);assert.equal(none.nextSeed,r.nextSeed);
assert.equal(propose({...base,maxStates:1}).internalStatus,'budget-exhausted');
const attribute=propose({...base,templates:[{id:'statue',kind:'attribute',attribute:'statue'}],pois:[{id:'p',stationId:'c',attribute:'statue',confirmed:true}]});
assert.deepEqual(attribute.publicOutput.proposal,{templateId:'statue',kind:'attribute',attribute:'statue',deadline:4});
const frame={inningId:'i1',frame:{slot:0,teamId:'A',region:'east',observedAt:0}};
assert.equal(propose({...base,frames:[frame]}).publicOutput.proposal,null);
assert.throws(()=>propose({...base,frames:[{...frame,frame:{...frame.frame,slot:1}}]}),TypeError);
// In strict mode staying until the next tick and a one-tick walk
// have identical elapsed time but different movement requirements.
const shortBoard={...board,input:{...board.input,walks:[{linkId:'ab',fromStationId:'a',toStationId:'b',duration:1}]}};
const short={...base,board:shortBoard,initialStations:['a'],deadline:2,templates:[{id:'stay',kind:'visit-any',stationIds:['a']},{id:'move',kind:'visit-any',stationIds:['b']}],strictInterior:true,targetDifficulty:500};
assert.equal(propose({...short,weights:[1,0,0],seed:42}).publicOutput.proposal.templateId,'move');
assert.equal(propose({...short,weights:[0,0,1]}).publicOutput.proposal.templateId,'move');
assert.equal(propose({...short,templates:[short.templates[0]],weights:[0,0,1]}).publicOutput.proposal.templateId,'stay');
console.log('Verified synthetic M2 proposal pipeline checks passed');
