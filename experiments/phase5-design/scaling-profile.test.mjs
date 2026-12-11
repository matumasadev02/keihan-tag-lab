import assert from 'node:assert/strict';
import {runScalingProfile} from './scaling-profile.mjs';
const r=runScalingProfile();
assert.deepEqual(r.routing.map(x=>x.stations),[4,16,32,59]);
for(const x of r.routing){assert.ok(Number.isFinite(x.medianBatchMs)&&x.medianBatchMs>=0);assert.ok(x.checks.every(v=>JSON.stringify(v)===JSON.stringify(x.checks[0])));assert.equal(x.checks[0].length,24);assert.ok(x.checks[0].every(v=>v&&Number.isSafeInteger(v.expanded)));}
assert.equal(r.model.length,12);
for(const x of r.model){assert.ok(x.checks.every(v=>JSON.stringify(v)===JSON.stringify(x.checks[0])));assert.notEqual(x.checks[0].supportEqual,false);}
assert.ok(r.model.some(x=>x.checks[0].rootsKind==='budget-exhausted'));
assert.ok(r.model.some(x=>x.checks[0].supportEqual===true));
console.log('SCALING_PROFILE '+JSON.stringify({environment:r.environment,routing:r.routing.map(x=>({stations:x.stations,queries:x.queries,medianBatchMs:x.medianBatchMs,expanded:x.checks[0].reduce((s,v)=>s+v.expanded,0)})),model:r.model.map(x=>({offset:x.offset,maxStates:x.maxStates,medianBatchMs:x.medianBatchMs,...x.checks[0]}))}));
