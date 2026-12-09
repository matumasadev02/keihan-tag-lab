import assert from 'node:assert/strict';
import {canonicalJSON,digest,runFixtureBatch,summaryJSONL,reconcileSummaries} from './fixture-run-output.mjs';
const codeVersion='bdcbed3ef917d538f845f04bc65386b44a3f70b6';
assert.equal(digest({b:1,a:2}),digest({a:2,b:1}));
assert.throws(()=>canonicalJSON({x:undefined}));
assert.throws(()=>canonicalJSON(Array(2)));
assert.throws(()=>canonicalJSON(NaN));
for(const teamCount of [2,3]){
  const opts={codeVersion,teamCount,seeds:[0,42],options:{encounter:'denied',missionByRunner:{A:{visitMission:true}},subPoint:0}};
  const a=runFixtureBatch(opts);
  assert.deepEqual(a,runFixtureBatch(opts));
  assert.ok(a.records.every(r=>r.summary.status==='normal'));
  assert.ok(a.records.every(r=>r.summary.metrics.capture.denominator===teamCount&&r.summary.metrics.cap.numerator===teamCount));
  const rows=summaryJSONL(a).trim().split('\n').map(JSON.parse);
  assert.equal(rows.length,2);
  assert.ok(rows.every(r=>!Object.hasOwn(r,'internal')&&r.rankGroups!==null));
  assert.deepEqual(reconcileSummaries(rows,rows.toReversed()).rows,reconcileSummaries([],rows).rows);
  const {resultHash,...bad}=rows[0];bad.reason='changed';
  assert.equal(reconcileSummaries(rows,[{...bad,resultHash:digest(bad)}]).reason,'identity-conflict');
  assert.equal(reconcileSummaries(rows,[{...bad,resultHash}]).reason,'hash-mismatch');
  const stopped=runFixtureBatch({...opts,options:{...opts.options,safetyAt:1}});
  assert.ok(stopped.records.every(r=>r.summary.status!=='normal'&&r.summary.rankGroups===null));
  assert.ok(stopped.records.every(r=>r.summary.metrics.capture.denominator===0));
  assert.notEqual(stopped.inputHash,a.inputHash);
}
console.log('Fixture run output and identity checks passed');
