import assert from 'node:assert/strict';
import {scoreFixtureCandidates as score,compareWeightFixtures as compare} from './m2-score-sensitivity.mjs';
const row=(stateId,seconds,requiresMove)=>({stateId,seconds,requiresMove});
const base={stateIds:['x','y'],window:10,targetDifficulty:500,candidates:[
 {id:'a',times:[row('x',5,true),row('y',5,true)]},
 {id:'b',times:[row('x',0,false),row('y',10,true)]},
 {id:'c',times:[row('x',2,false),row('y',2,false)]}
]};
assert.deepEqual(score(base),[{id:'a',scores:[1000,1000,1000]},{id:'b',scores:[500,0,500]},{id:'c',scores:[700,1000,0]}]);
const config={...base,weightSets:[{id:'balanced',weights:[1,1,1]},{id:'fair',weights:[0,1,0]}],seeds:[100006,100007]};
const r=compare(config);
assert.equal(r.rows.length,8);
assert.deepEqual(compare({...config,stateIds:['y','x'],candidates:[...base.candidates].reverse(),weightSets:[...config.weightSets].reverse(),seeds:[...config.seeds].reverse()}),r);
assert.ok(r.rows.find(x=>x.weightId==='balanced'&&x.method==='M2a').draws.every(x=>x.selectedId==='a'));
assert.deepEqual(r.rows.find(x=>x.weightId==='fair'&&x.method==='M2a').draws[0].eligibleIds,['a','c']);
assert.throws(()=>score({...base,candidates:[{id:'bad',times:[row('x',1,true),row('x',1,true)]}]}),TypeError);
assert.throws(()=>score({...base,candidates:[{id:'bad',times:[row('x',null,true),row('y',1,true)]}]}),TypeError);
console.log('M2 synthetic metric and weight sensitivity checks passed');
