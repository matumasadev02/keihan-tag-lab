import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {createEventBelief} from './event-belief.mjs';
import {estimatePublicBelief} from './public-belief.mjs';
import {railSettings} from '../phase5-design/rail-four-condition.mjs';
import {loadBoardInput} from '../../engine/phase4-baseline/board-input.mjs';
import {scheduleOptions,competitionStations} from '../phase4-baseline/board-match/run.mjs';
const board=railSettings().board,base={board,start:2,cap:14,initialStations:['a','b'],waitSeconds:1,maxStates:10000};
const session=createEventBelief(base);
function compare(at,history){
 const a=session.estimate({at,history}),b=estimatePublicBelief({...base,at,history});
 assert.equal(a.kind,b.kind);
 assert.deepEqual(a.distribution.map(x=>x.state),b.distribution.map(x=>x.state));
 for(let i=0;i<a.distribution.length;i++)assert.ok(Math.abs(a.distribution[i].mass-b.distribution[i].mass)<1e-12);
 return a;
}
const first=compare(5,[]);assert.equal(first.reused,false);
const second=compare(7,[]);assert.equal(second.reused,true);
const delayed=[{observedAt:4,publishedAt:8,stations:['a','b']}];
const third=compare(8,delayed);assert.equal(third.reused,false);
const fourth=compare(10,delayed);assert.equal(fourth.reused,true);
assert.equal(compare(11,[...delayed,...delayed]).reused,true);
assert.equal(compare(11,[]).reused,false);
assert.throws(()=>session.estimate({at:8,history:[{observedAt:8,publishedAt:9,stations:['a']}]}),TypeError);
assert.equal(createEventBelief({...base,maxStates:1}).estimate({at:7,history:[]}).kind,'budget-exhausted');
const real=loadBoardInput({scheduleOptions,competitionStations});
assert.equal(real.input.stations.length,59);
const long=[];
for(const maxStates of [64,1000,10000]){
 const s=createEventBelief({board:real,start:300,cap:2100,initialStations:['jr_takatsuki','jr_kyoto','jr_osaka'],waitSeconds:60,maxStations:59,maxStates});
 for(const elapsed of [60,300,900,1799]){
   const begin=performance.now(),r=s.estimate({at:300+elapsed,history:[]}),ms=performance.now()-begin;
   assert.ok(['estimated-belief','budget-exhausted'].includes(r.kind));assert.ok(r.expanded<=maxStates);
   if(r.kind==='estimated-belief')assert.ok(Math.abs(r.distribution.reduce((n,x)=>n+x.mass,0)-1)<1e-10);
   else assert.deepEqual(r.distribution,[]);
   long.push({maxStates,elapsed,kind:r.kind,states:r.distribution.length,expanded:r.expanded,work:r.work,boundaries:r.boundaries,reused:r.reused,ms});
 }
}
console.log('EVENT_BELIEF_LONG '+JSON.stringify({short:{first:first.work,increment:second.work,delayedReplay:third.work},long}));
