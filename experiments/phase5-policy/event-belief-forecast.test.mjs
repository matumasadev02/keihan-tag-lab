import assert from 'node:assert/strict';
import {createEventBelief} from './event-belief.mjs';
import {estimatePublicBelief} from './public-belief.mjs';
import {railSettings} from '../phase5-design/rail-four-condition.mjs';
const board=railSettings().board,base={board,start:2,cap:14,initialStations:['a','b'],waitSeconds:1,maxStates:10000};
const session=createEventBelief(base),history=[{observedAt:4,publishedAt:5,stations:['a','b']}];
const r=session.forecast({at:5,history,forecastTimes:[5,7,9,12]});
for(const x of r.results){
 const b=estimatePublicBelief({...base,at:x.at,history});
 assert.equal(x.result.kind,b.kind);
 assert.deepEqual(x.result.distribution.map(v=>v.state),b.distribution.map(v=>v.state));
 for(const [i,v] of b.distribution.entries())assert.ok(Math.abs(x.result.distribution[i].mass-v.mass)<1e-12);
}
const next=session.estimate({at:6,history});
assert.equal(next.reused,true);
assert.throws(()=>session.forecast({at:6,history:[{observedAt:6,publishedAt:7,stations:['a']}],forecastTimes:[7]}),TypeError);
const delayed=[...history,{observedAt:5,publishedAt:7,stations:['a','b']}];
assert.equal(session.estimate({at:7,history:delayed}).reused,false);
console.log('Event forecast checkpoint isolation and short-reference equivalence passed');
