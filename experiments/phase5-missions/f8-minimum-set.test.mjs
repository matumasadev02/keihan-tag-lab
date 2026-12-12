import assert from 'node:assert/strict';
import {test} from 'node:test';
import {minimumSets} from './f8-minimum-set.mjs';
const c=id=>({candidateId:id,confirmed:false,missionEligible:false});
const verdict=kind=>({kind,missionEligible:false,publicProposal:null});
test('exhaustive enumeration, equal minima and stable order',()=>{
 const v=cs=>verdict(cs.some(x=>x.candidateId==='a')&&cs.length>=2?'feasible-under-assumptions':'infeasible');
 const r=minimumSets([c('c'),c('a'),c('b')],v);
 assert.equal(r.checks.length,7);
 assert.equal(r.minimumCardinality,2);
 assert.deepEqual(r.minimumSets,[['a','b'],['a','c']]);
 assert.deepEqual(r,minimumSets([c('b'),c('c'),c('a')],v));
 assert.equal(r.monotonicityViolations.length,0);
});
test('unresolved and inconsistent verdicts cannot establish minimality',()=>{
 const a=minimumSets([c('a'),c('b')],cs=>verdict(cs.length===2?'feasible-under-assumptions':'budget-exhausted'));
 assert.equal(a.status,'unresolved');assert.equal(a.minimumCardinality,null);
 const b=minimumSets([c('a'),c('b')],cs=>verdict(cs.length===1?'feasible-under-assumptions':'infeasible'));
 assert.equal(b.status,'unresolved');assert.equal(b.monotonicityViolations.length,2);
 const d=minimumSets([],()=>{throw Error('unexpected')});
 assert.equal(d.status,'no-feasible-set');assert.equal(d.minimumCardinality,null);
 assert.throws(()=>minimumSets([c('a'),c('a')],()=>verdict('infeasible')));
 assert.throws(()=>minimumSets([c('a')],()=>({kind:'infeasible',missionEligible:true,publicProposal:null})));
});
