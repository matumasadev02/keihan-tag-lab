import assert from 'node:assert/strict';
import {estimatePublicBelief as estimate} from './public-belief.mjs';
import {enumeratePublicRoots} from '../phase5-missions/public-history-roots.mjs';
const stations=['a','b','c','d'];
const board={kind:'synthetic-board-input',input:{horizon:20,stations,trips:[],walks:[{linkId:'ac',fromStationId:'a',toStationId:'c',duration:3}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}},competitionStations:stations};
const base={board,at:1,cap:12,initialStations:['a','b'],history:[]};
const r=estimate(base);
const mass=(r,mode,station)=>r.distribution.filter(x=>x.state.mode===mode&&x.state.stationId===station).reduce((s,x)=>s+x.mass,0);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12);
near(mass(r,'station','a'),.25);near(mass(r,'station','b'),.5);
near(r.distribution.find(x=>x.state.mode==='walking').mass,.25);
near(r.distribution.reduce((s,x)=>s+x.mass,0),1);
assert.deepEqual(estimate({...base,initialStations:['b','a'],actualStation:'d'}),r);
assert.deepEqual(estimate({...base,history:[{observedAt:1,publishedAt:1,stations:null}]}),r);
const late={...base,at:3,history:[{observedAt:1,publishedAt:3,stations:['a']}]};
assert.deepEqual(estimate(late),estimate({...late,history:[{observedAt:1,publishedAt:1,stations:['a']}]}));
for(const at of [0,1,2,3,4]){
 const o={...base,at},belief=estimate(o),roots=enumeratePublicRoots(o);
 assert.deepEqual(belief.distribution.map(x=>x.state),roots.roots);
 near(belief.distribution.reduce((s,x)=>s+x.mass,0),1);
}
assert.equal(estimate({...base,history:[{observedAt:1,publishedAt:1,stations:['d']}]}).kind,'zero-likelihood');
assert.equal(estimate({...base,maxStates:1}).kind,'budget-exhausted');
assert.throws(()=>estimate({...base,history:[{observedAt:1,publishedAt:2,stations:['a']}]}),TypeError);
console.log('Public belief mass, support, and delayed observation checks passed');
