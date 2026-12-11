import assert from 'node:assert/strict';
import {estimatePublicBelief,estimatePublicBeliefBatch} from './public-belief.mjs';
import {enumeratePublicRoots} from '../phase5-missions/public-history-roots.mjs';
import {railSettings} from '../phase5-design/rail-four-condition.mjs';
import {loadBoardInput} from '../../engine/phase4-baseline/board-input.mjs';
import {scheduleOptions,competitionStations} from '../phase4-baseline/board-match/run.mjs';
import {performance} from 'node:perf_hooks';
const board=railSettings().board,base={board,start:2,at:5,cap:14,initialStations:['a','b'],history:[{observedAt:4,publishedAt:5,stations:['a','b']}]};
const forecastTimes=[5,7,9,12];
let savings=null;
for(const maxStates of [16,128,10000]){
 const input={...base,maxStates};
 const batch=estimatePublicBeliefBatch({...input,forecastTimes});
 const independent=forecastTimes.map(at=>({at,result:estimatePublicBelief({...input,at})}));
 assert.deepEqual(batch.results,independent);
 const separate=independent.reduce((s,x)=>s+x.result.expanded,0);
 assert.ok(batch.expanded<=separate);
 if(maxStates===10000){assert.ok(batch.expanded<separate);savings={separate,batch:batch.expanded};}
}
assert.throws(()=>estimatePublicBeliefBatch({...base,history:[{observedAt:5,publishedAt:6,stations:['b']}],forecastTimes}),TypeError);
assert.throws(()=>estimatePublicBeliefBatch({...base,forecastTimes:[4]}),TypeError);
const real=loadBoardInput({scheduleOptions,competitionStations});
assert.equal(real.input.stations.length,59);
const input={board:real,start:300,at:359,cap:420,initialStations:['jr_takatsuki'],history:[],waitSeconds:60,maxStates:10000,maxStations:59};
assert.throws(()=>estimatePublicBelief({...input,maxStations:4}),TypeError);
const begin=performance.now();
const root=enumeratePublicRoots(input),belief=estimatePublicBelief(input);
const ms=performance.now()-begin;
assert.equal(root.kind,'enumerated');assert.equal(belief.kind,'estimated-belief');
assert.deepEqual(root.roots,belief.distribution.map(x=>x.state));
assert.ok(Math.abs(belief.distribution.reduce((s,x)=>s+x.mass,0)-1)<1e-12);
console.log('BATCHED_BELIEF_SCALE '+JSON.stringify({savings,stations:59,elapsed:59,rootCount:root.roots.length,expanded:belief.expanded,ms}));

 // Explicit size sweep with branching, unlike the short real-graph input.
const sweep=[];
for(const n of [4,16,32,59]){
 const stations=Array.from({length:n},(_,i)=>'s'+i);
 const walks=stations.flatMap((fromStationId,i)=>[1,2].map(d=>({linkId:fromStationId+'-'+d,fromStationId,toStationId:stations[(i+d)%n],duration:d+1})));
 const board={kind:'synthetic-board-input',input:{horizon:20,stations,trips:[],walks,buffers:{initial:0,walk:1,samePlatform:1,differentPlatform:1}},competitionStations:stations};
 const x={board,at:6,cap:12,initialStations:stations,history:[],maxStations:n,maxStates:10000};
 const t=performance.now(),roots=enumeratePublicRoots(x),belief=estimatePublicBelief(x),ms=performance.now()-t;
 assert.equal(roots.kind,'enumerated');assert.equal(belief.kind,'estimated-belief');
 assert.deepEqual(roots.roots,belief.distribution.map(v=>v.state));
 assert.ok(roots.roots.length>n);
 assert.ok(Math.abs(belief.distribution.reduce((s,v)=>s+v.mass,0)-1)<1e-12);
 sweep.push({stations:n,rootCount:roots.roots.length,expanded:belief.expanded,ms});
}
console.log('BRANCHING_SIZE_SWEEP '+JSON.stringify(sweep));
