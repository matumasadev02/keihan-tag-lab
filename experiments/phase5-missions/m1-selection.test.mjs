import assert from 'node:assert/strict';
import {selectPublicVisit} from './m1-selection.mjs';
const base={at:2,deadline:8,cap:12,slot:0,seed:42,candidateResult:{kind:'candidate-set',candidates:['c','a','b']}};
const r=selectPublicVisit(base);
assert.equal(r.nextSeed,(Math.imul(42,1664525)+1013904223)>>>0);
assert.equal(r.internalStatus,'proposed');
assert.equal(r.publicOutput.proposal.kind,'synthetic-visit');
assert.equal(r.publicOutput.proposal.deadline,8);
assert.ok(base.candidateResult.candidates.includes(r.publicOutput.proposal.stationId));
assert.deepEqual(selectPublicVisit({...base,candidateResult:{kind:'candidate-set',candidates:['a','b','c']}}),r);
assert.deepEqual(selectPublicVisit({...base,privateActualStation:'a'}),selectPublicVisit({...base,privateActualStation:'c'}));
for(const candidateResult of [{kind:'unknown',candidates:[]},{kind:'no-common-candidate',candidates:[]},{kind:'budget-exhausted',roots:[]},{kind:'inconsistent-public-history',roots:[]}]){
 const no=selectPublicVisit({...base,candidateResult});
 assert.deepEqual(no.publicOutput,{slot:0,at:2,proposal:null});
 assert.equal(no.nextSeed,r.nextSeed);
 assert.equal(no.internalStatus,candidateResult.kind);
}
assert.throws(()=>selectPublicVisit({...base,deadline:12}),TypeError);
assert.throws(()=>selectPublicVisit({...base,candidateResult:{kind:'candidate-set',candidates:[]}}),TypeError);
assert.throws(()=>selectPublicVisit({...base,candidateResult:{kind:'budget-exhausted',roots:[{}]}}),TypeError);
console.log('M1 public proposal, empty candidate, one-draw and deterministic replay checks passed');
