import test from 'node:test';
import assert from 'node:assert/strict';
import {profiles,settingsFor} from './long-balance.mjs';
import {replayFixture59History} from './multi-slot-59-replay.mjs';

const settings=settingsFor(profiles[0],'lookahead',2);
const start=100;
const base={settings,inning:'i1',runner:'A',hunters:['B'],start,terminal:start+settings.clock.T,
 frames:[{slot:101,observedAt:101},{slot:701,observedAt:701},{slot:900,observedAt:900}]};
function mock(calls){
 return input=>{
   calls.push(input);
   return {nextSeed:(Math.imul(input.seed,1664525)+1013904223)>>>0,internalStatus:'proposed',
     publicOutput:{slot:input.slot,at:input.at,proposal:{templateId:'v',kind:'visit-any',
       deadline:input.deadline,stationIds:[settings.board.competitionStations[0]]}}};
 };
}

test('two fixed slots on the real 59-station board use only received public prefixes',()=>{
 const calls=[];
 const r=replayFixture59History({...base,privateActualStation:'secret',privateSub:'secret'},mock(calls));
 assert.equal(settings.board.input.stations.length,59);
 assert.deepEqual(r.schedule,[{slot:0,at:101,deadline:701},{slot:1,at:701,deadline:1301}]);
 assert.deepEqual(calls.map(x=>x.frames.map(f=>f.frame.slot)),[[101],[101,701]]);
 assert.ok(calls.every(x=>x.maxStations===59&&x.strictInterior&&x.eventMode&&x.longVisitMode));
 assert.ok(calls.every(x=>!Object.hasOwn(x,'privateActualStation')&&!Object.hasOwn(x,'privateSub')));
 assert.equal(calls[1].seed,r.internal[0].nextSeed);
 assert.equal(r.projection.mainPlan.length,2);
 assert.ok(r.projection.notices.length>0);
 assert.ok(r.projection.notices.every(n=>n.status==='pending'&&n.attributes.length===0));
 assert.equal(r.authorization,false);
});

test('control terminal prevents post-terminal generation and notification',()=>{
 const calls=[];
 const r=replayFixture59History({...base,terminal:701},mock(calls));
 assert.equal(calls.length,1);
 assert.equal(r.internal[1].status,'not-reached');
 assert.equal(r.projection.slotProjections[1].main,null);
 assert.equal(r.projection.mainPlan.length,1);
 assert.deepEqual(r.projection.notices,[]);
});
