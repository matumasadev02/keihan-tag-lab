import test from 'node:test';
import assert from 'node:assert/strict';
import {alignedPrefix} from './matched-second-slot.mjs';
const scope={inning:'i1',runner:'A',hunters:['B'],start:100,at:701};
const row={...scope,events:[{at:100},{at:800}],regionNotices:[{slot:101,region:'r'},{slot:701,region:'s'},{slot:702,region:'future'}],
 privateActualStation:'secret',privateSub:'secret'};
test('matched prefix uses only same-role received history and requires continuation',()=>{
 const r=alignedPrefix(row,scope);
 assert.deepEqual(r,[{slot:101,region:'r'},{slot:701,region:'s'}]);
 r[0].region='changed';
 assert.equal(row.regionNotices[0].region,'r');
 for(const patch of [{runner:'B'},{hunters:['C']},{start:99},{inning:'i2'},{events:[{at:701}]}])
   assert.equal(alignedPrefix({...row,...patch},scope),null);
 assert.equal(alignedPrefix(null,scope),null);
});
