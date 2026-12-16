import test from 'node:test';
import assert from 'node:assert/strict';
import {fixedFixtureSchedule,projectFixtureSchedule} from './main-multiple-slots.mjs';
import {adjudicateInning} from '../../engine/adjudication/adjudicate.mjs';

const clock={inning:'i1',s:10,T:20,hard:40,hunters:['B','C']};
const timing={offset:0,period:4,duration:4};
const schedule=fixedFixtureSchedule({clock,timing});
const output=(s,proposal=true)=>({slot:s.slot,at:s.at,proposal:proposal?
 {templateId:'visit',kind:'visit-any',stationIds:['a'],deadline:s.deadline}:null});
const outputs=schedule.map((s,i)=>output(s,i!==1));
const continuity=(t,extra={})=>({inning:'i1',verified:true,kind:'continuity',through:t,receipt:t,...extra});
const events=[10,14,18,22,26,30].map(t=>continuity(t));
const base={clock,timing,now:30,outputs,noticeTicks:[14,18,22,26,30],events,publicStops:[]};
const project=(overrides={})=>projectFixtureSchedule({...base,...overrides});

test('fixed schedule resets per inning, no overlap or cap-equal slot',()=>{
 assert.deepEqual(schedule,[{slot:0,at:10,deadline:14},{slot:1,at:14,deadline:18},
   {slot:2,at:18,deadline:22},{slot:3,at:22,deadline:26}]);
 assert.deepEqual(fixedFixtureSchedule({clock:{...clock,s:100,hard:140},timing}),
   schedule.map(s=>({...s,at:s.at+90,deadline:s.deadline+90})));
 assert.deepEqual(fixedFixtureSchedule({clock:{...clock,hard:19},timing}),schedule.slice(0,2));
 assert.deepEqual(fixedFixtureSchedule({clock,timing:{...timing,offset:20}}),[]);
 assert.throws(()=>fixedFixtureSchedule({clock,timing:{...timing,period:3}}),TypeError);
 assert.throws(()=>fixedFixtureSchedule({clock,timing:{...timing,duration:1}}),TypeError);
});

test('explicit empty slot and same-tick handoff feed the existing adjudicator',()=>{
 const r=project();
 assert.equal(r.slotProjections[1].main,null);
 assert.deepEqual(r.mainPlan,[{id:'fixture-main-0',start:10,deadline:14},
   {id:'fixture-main-2',start:18,deadline:22},{id:'fixture-main-3',start:22,deadline:26}]);
 const a=adjudicateInning({...clock,W:1,V:1,now:32,closedThrough:31,runner:'A',systemActors:['S'],mainPlan:r.mainPlan},[]);
 assert.equal(a.kind,'normal');
 assert.deepEqual(a.main.map(m=>[m.id,m.result.status]),r.mainPlan.map(m=>[m.id,'failed']));
 assert.equal(a.effects.length,3);
 assert.deepEqual(project({outputs:[...outputs].reverse()}),r);
 assert.throws(()=>project({outputs:outputs.slice(1)}),TypeError);
 assert.throws(()=>project({outputs:[outputs[0],outputs[0],...outputs.slice(2)]}),TypeError);
 assert.throws(()=>project({outputs:outputs.map((o,i)=>i===1?{...o,at:o.at+1}:o)}),TypeError);
});

test('fixed-time prefix is stable, late continuity cannot issue retrospectively',()=>{
 const first=project({now:18,outputs:outputs.slice(0,3)});
 const later=project({events:[...events,{inning:'i1',verified:true,kind:'result',
   target:'fixture-main-0',receipt:19,status:'achieved',responsibility:'undetermined',attributes:[]}]});
 assert.deepEqual(later.slotProjections.slice(0,3),first.slotProjections);
 assert.deepEqual(later.notices.filter(n=>n.tick<=18),first.notices);
 const missing=project({events:events.map(e=>e.through===18?{...e,receipt:19}:e)});
 assert.equal(missing.slotProjections[2].main,null);
 assert.ok(missing.notices.every(n=>n.main.id!=='fixture-main-2'));
 assert.throws(()=>project({now:18}),TypeError);
});

test('received stop prevents later plans and notices, no retroactive prefix change',()=>{
 const r=project({publicStops:[{tick:18,receipt:18}]});
 assert.deepEqual(r.mainPlan,[{id:'fixture-main-0',start:10,deadline:14}]);
 assert.ok(r.notices.every(n=>n.tick<18));
 assert.deepEqual(r.notices,project().notices.filter(n=>n.tick<18));
 assert.ok(project().notices.every(n=>n.tick<30&&n.attributes.length===0&&n.recipients.length===2));
});
