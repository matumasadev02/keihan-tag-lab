import assert from 'node:assert/strict';
import {test} from 'node:test';
import {catalogue,replaySubset,selectVerified,project} from './f8-common-catalogue.mjs';

const candidate=(id,stationId)=>({candidateId:'osm:node:'+id,confirmed:false,missionEligible:false,associations:[{stationId,missionEligible:false,status:'unknown',times:null}]});
test('catalogue contains single and multiple station alternatives, uses synthetic template IDs',()=>{
 const a=candidate(1,'a'),b=candidate(2,'b'),c=candidate(3,'a');
 const t=catalogue([c,b,a]);
 assert.deepEqual(t,catalogue([a,b,c]));
 assert.deepEqual(t.find(x=>x.id==='fixture-multi-first').candidates,[a,b]);
 assert.equal(t.find(x=>x.id==='fixture-all').candidates.length,3);
 assert.equal(catalogue([]).length,0);
 assert.throws(()=>catalogue([a,a]));
 assert.throws(()=>catalogue([{...a,confirmed:true}]));
});
test('offline replay has strict envelope, accepted empty and safe fallback',()=>{
 const request={candidateIds:['fixture-single-0','fixture-all']};
 const ok=ids=>({status:'ok',text:JSON.stringify({candidateIds:ids})});
 assert.deepEqual(replaySubset(request,ok([])),{status:'accepted',ids:[]});
 assert.deepEqual(replaySubset(request,ok(['fixture-all'])),{status:'accepted',ids:['fixture-all']});
 for(const r of [ok(['unknown']),ok(['fixture-all','fixture-all']),{status:'ok',text:' '.repeat(4097)},{status:'ok',text:'{"candidateIds":[],"private":1}'}, {status:'ok',text:'not-json'}]){
   assert.deepEqual(replaySubset(request,r),{status:'invalid',ids:request.candidateIds});
 }
 for(const status of ['unavailable','cost-limit'])assert.deepEqual(replaySubset(request,{status,text:null}),{status,ids:request.candidateIds});
});
test('selector only accepts verified templates; budget and empty suppress selection',()=>{
 const verdict=(id,kind)=>({id,result:{kind,missionEligible:false,publicProposal:null}});
 const verified={checked:[verdict('a','feasible-under-assumptions'),verdict('b','infeasible'),verdict('c','budget-exhausted')]};
 const run=(ids,method='M2a')=>selectVerified({verified,ids,method,seed:42,slot:2,at:0});
 for(const method of ['M1','M2a']){
   const positive=run(['a','b'],method);
   assert.equal(positive.internalSelectedId,'a');
   assert.deepEqual(positive.publicOutput,{slot:2,at:0,proposal:null});
   assert.equal(positive.missionEligible,false);
   for(const ids of [[],['b'],['a','c']]){
     const negative=run(ids,method);
     assert.equal(negative.internalSelectedId,null);
     assert.equal(negative.nextSeed,positive.nextSeed);
   }
 }
 assert.throws(()=>run(['missing']));
});
test('projection strips fixture private fields but not a real match test',()=>{
 const publicInput={slot:1};
 assert.deepEqual(project({publicInput,privateState:{station:'a'}}),project({publicInput,privateState:{station:'b'}}));
 assert.throws(()=>project({publicInput,privateState:{},extra:true}));
});
