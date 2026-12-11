import assert from 'node:assert/strict';
import {selectScoredFixture as select} from './m2-selector.mjs';
const candidates=[{id:'a',scores:[900,100]},{id:'b',scores:[500,900]},{id:'c',scores:[400,100]}];
const base={candidates,weights:[1,2],seed:42};
for(const method of ['M1','M2a','M2b','M2c']){
 const r=select({...base,method});
 assert.equal(r.nextSeed,(Math.imul(42,1664525)+1013904223)>>>0);
 assert.deepEqual(select({...base,method,candidates:[...candidates].reverse()}),r);
 assert.equal(select({...base,method,candidates:[]}).nextSeed,r.nextSeed);
 assert.equal(select({...base,method,candidates:[]}).selectedId,null);
}
assert.equal(select({...base,method:'M2a'}).selectedId,'b');
assert.deepEqual(select({...base,method:'M2b'}).eligibleIds,['a','b']);
assert.equal(select({...base,method:'M2c',weights:[0,0]}).fallback,'uniform-zero-weight');
assert.equal(select({...base,method:'M2c',candidates:[{id:'zero',scores:[0,0]},{id:'positive',scores:[1,1]}]}).selectedId,'positive');
assert.deepEqual(select({...base,method:'M2a',weights:[0,0]}).eligibleIds,['a','b','c']);
assert.throws(()=>select({...base,method:'M2a',candidates:[candidates[0],candidates[0]]}),TypeError);
assert.throws(()=>select({...base,method:'M2a',weights:[1,NaN]}),TypeError);
console.log('M1 and M2 synthetic selector checks passed');
