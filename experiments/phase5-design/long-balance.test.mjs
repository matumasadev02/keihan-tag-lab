import assert from 'node:assert/strict';
import {modes,profiles,runBalanceCase,summarizeBalance} from './long-balance.mjs';
// Small CI smoke: two seeds in reference, one seed per alternate profile.
const rows=[];
for(const profile of profiles)for(const teamCount of profile.id==='reference'?[2,3]:[2])
 for(const seed of profile.id==='reference'?[100054,100055]:[100054])for(const mode of modes)
 rows.push(runBalanceCase({profile,teamCount,seed,mode}));
assert.equal(rows.length,28);
for(const a of rows.filter(r=>r.mode==='lookahead')){
 const b=rows.find(r=>r.mode==='public-control'&&r.profile===a.profile&&r.seed===a.seed&&r.teamCount===a.teamCount);
 assert.deepEqual(a.audit,b.audit);assert.deepEqual(a.metrics,b.metrics);
}
assert.ok(rows.some(r=>r.mode==='avoidance'&&r.frames>0));
assert.ok(rows.some(r=>r.metrics.issued.value>0));
for(const r of rows)if(r.metrics.issued.state==='normal')assert.ok(r.metrics.achieved.value<=r.metrics.issued.value);
console.log('LONG_BALANCE '+JSON.stringify({rows:rows.map(({audit,...r})=>r),paired:summarizeBalance(rows).map(s=>({...s,metrics:Object.fromEntries(Object.entries(s.metrics).map(([k,v])=>[k,{pairs:v.completePairs,mean:v.meanDifference}]))}))}));
