import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {createEventBelief} from './event-belief.mjs';
import {railSettings} from '../phase5-design/rail-four-condition.mjs';
import {first59Settings} from '../phase5-design/first-59-integrated.mjs';
function projected(result,start,buffer,at){
 const out=new Map();
 for(const x of result.distribution){
   const s=x.state.context&&at-x.state.context.arrivedAt>=buffer?{...x.state,context:{kind:'initial',arrivedAt:start}}:x.state;
   const k=JSON.stringify(s);out.set(k,(out.get(k)??0)+x.mass);
 }
 return out;
}
function equal(a,b,at,start,buffer){
 assert.equal(a.kind,b.kind);
 if(a.kind!=='estimated-belief')return;
 const x=projected(a,start,buffer,at),y=projected(b,start,buffer,at);
 assert.deepEqual([...x.keys()].sort(),[...y.keys()].sort());
 for(const [k,v] of x)assert.ok(Math.abs(v-y.get(k))<1e-10);
}
const board=railSettings().board,short={board,start:2,cap:14,initialStations:['a','b'],maxStates:10000};
const a=createEventBelief(short),b=createEventBelief({...short,aggregateContext:true});
for(const [at,history] of [[5,[]],[8,[{observedAt:4,publishedAt:7,stations:['a','b']}]], [10,[{observedAt:4,publishedAt:7,stations:['a','b']}]]]){
 const f=a.forecast({at,history,forecastTimes:[at,at+1,13]}),g=b.forecast({at,history,forecastTimes:[at,at+1,13]});
 for(let i=0;i<f.results.length;i++)equal(f.results[i].result,g.results[i].result,f.results[i].at,2,Math.max(...Object.values(board.input.buffers)));
}
const {base}=first59Settings(),real=base.board,start=base.clock.h0,cap=start+base.clock.T,buffer=Math.max(...Object.values(real.input.buffers));
const input={board:real,start,cap,initialStations:real.input.stations,waitSeconds:base.clock.waitSeconds,maxStations:59};
const rows=[];
for(const maxStates of [10000,50000])for(const aggregateContext of [false,true]){
 const begin=performance.now(),before=process.memoryUsage(),session=createEventBelief({...input,maxStates,aggregateContext});
 const values=[];
 for(const offset of [60,300,900,1799]){
   const at=start+offset,t=performance.now(),r=session.estimate({at,history:[]});
   assert.ok(['estimated-belief','budget-exhausted'].includes(r.kind));assert.ok(r.expanded<=maxStates);
   if(r.kind==='estimated-belief')assert.ok(Math.abs(r.distribution.reduce((n,x)=>n+x.mass,0)-1)<1e-10);
   values.push({at,offset,result:r,ms:performance.now()-t});
 }
 const after=process.memoryUsage();
 rows.push({maxStates,aggregateContext,values,elapsedMs:performance.now()-begin,heapBefore:before.heapUsed,heapAfter:after.heapUsed,rssBefore:before.rss,rssAfter:after.rss,processMaxRssKiB:process.resourceUsage().maxRSS});
}
for(const limit of [10000,50000]){
 const x=rows.find(r=>r.maxStates===limit&&!r.aggregateContext),y=rows.find(r=>r.maxStates===limit&&r.aggregateContext);
 for(let i=0;i<x.values.length;i++)if(x.values[i].result.kind==='estimated-belief'){
   equal(x.values[i].result,y.values[i].result,x.values[i].at,start,buffer);
   assert.ok(y.values[i].result.expanded<=x.values[i].result.expanded);
 }
}
assert.ok(rows.some(r=>r.aggregateContext&&r.values.some(v=>v.result.kind==='estimated-belief')));
console.log('PREDICTION_CONTEXT_BUDGET '+JSON.stringify(rows.map(({values,...row})=>({...row,values:values.map(({result,...v})=>({...v,kind:result.kind,states:result.distribution.length,expanded:result.expanded,work:result.work}))}))));

import {validateResearchLoop,createResearchInning} from '../../engine/phase4-baseline/research-loop.mjs';
import {profiles,settingsFor} from '../phase5-design/long-balance.mjs';
const settings=settingsFor(profiles[0],'avoidance',2);
const setup=budget=>validateResearchLoop({...settings,mainMission:null,mainNoticeOffsets:null,researchLoop:{...settings.researchLoop,maxStates:1,...(budget===undefined?{}:{maxPredictionStates:budget})}});
const q={at:settings.clock.h0+60,history:[]};
assert.equal(createResearchInning(setup(),settings.clock.h0,['B']).hunterEstimators.get('B').estimate(q).kind,'budget-exhausted');
assert.equal(createResearchInning(setup(10000),settings.clock.h0,['B']).hunterEstimators.get('B').estimate(q).kind,'estimated-belief');
console.log('Prediction explicit 10000 does not inherit mission budget 1');
