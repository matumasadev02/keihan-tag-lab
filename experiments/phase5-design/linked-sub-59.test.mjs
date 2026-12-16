import test from 'node:test';
import assert from 'node:assert/strict';
import {linkedCommittedWait,initialLinkedSub,linkedSubTick} from '../../engine/phase4-baseline/linked-sub-loop.mjs';
import {validateResearchLoop} from '../../engine/phase4-baseline/research-loop.mjs';
import {linked59Settings} from './linked-sub-59.mjs';
test('a committed wait covers the first interior attempt, not an in-transit destination',()=>{
 const p={mode:'waiting',stationId:'a',until:12};
 assert.equal(linkedCommittedWait(p,10),true);
 assert.equal(linkedCommittedWait(p,11),false);
 assert.equal(linkedCommittedWait({...p,mode:'on-train'},10),false);
 assert.equal(linkedCommittedWait({...p,mode:'transfer'},10),false);
 assert.equal(linkedCommittedWait(p,Number.MAX_SAFE_INTEGER),false);
 let s=initialLinkedSub({inning:'i1',runner:'A',seed:42});
 const parent={id:'m1',start:1,deadline:100};
 for(const at of [2,3,4,5]){
   const position={mode:'waiting',stationId:'a',until:5};
   s=linkedSubTick(s,{at,cap:1800,parent,blocked:false,position,
     canWait:linkedCommittedWait(position,at),verified:true});
 }
 assert.deepEqual(s.state.rows.map(r=>r.kind),['request','offer','accept','sub-achieve']);
 assert.equal(s.privateOffers.length,1);
});
test('59-station scope is explicit and preserves the 1800-second/60-second clock',()=>{
 const settings=linked59Settings(2,true);
 const validate=patch=>validateResearchLoop({...settings,mainMission:null,mainNoticeOffsets:null,
   researchLoop:{...settings.researchLoop,...patch}});
 const research=validate({});
 assert.equal(research.board.input.stations.length,59);
 assert.equal(research.cap,1800);
 assert.equal(research.waitSeconds,60);
 assert.equal(research.linkedSub59Mode,true);
 for(const patch of [{linkedSub59Mode:false},{linkedSubMode:false},{maxStations:32},{multiSlotOffsets:null},{eventMode:false}]){
   assert.throws(()=>validate(patch),TypeError);
 }
 const control=linked59Settings(2,false);
 assert.equal(Object.hasOwn(control.researchLoop,'linkedSub59Mode'),false);
});
