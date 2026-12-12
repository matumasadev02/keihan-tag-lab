import assert from 'node:assert/strict';
import {test} from 'node:test';
import {compilePoiTimes,verifyPoiFromPublicRoots,checkPoiTimePolicy} from './poi-time-policy.mjs';
const candidate=(stationId='a',id='node:1')=>({candidateId:id,missionEligible:false,confirmed:false,associations:[{stationId,missionEligible:false,status:'explicit-research-assumption',assumptionId:'fixture',times:{exitSeconds:1,outboundSeconds:2,dwellSeconds:1,returnSeconds:2,reentrySeconds:1}}]});
const station=(stationId='a',context={kind:'initial',arrivedAt:0})=>({mode:'station',stationId,context});
const empty={candidates:()=>[]};
const run=(roots,candidates=[candidate()],extra={})=>verifyPoiFromPublicRoots({roots,at:0,start:0,cap:100,deadline:7,earliestDeparture:0,actions:empty,waitSeconds:1,maxStates:100,maxSets:100,byStation:compilePoiTimes(candidates,['a','b']),...extra});
test('round-trip deadline, unknown and waiting not immediately free',()=>{
 assert.equal(run([station()]).kind,'feasible-under-assumptions');
 assert.equal(run([station()],[candidate()],{deadline:6}).kind,'infeasible');
 assert.equal(run([{mode:'waiting',stationId:'a',readyAt:1,context:station().context}]).kind,'infeasible');
 const u={...candidate(),associations:[{stationId:'a',missionEligible:false,status:'unknown',times:null}]};
 assert.equal(run([station()],[u]).kind,'no-time-qualified-candidate');
 assert.throws(()=>compilePoiTimes([{...candidate(),missionEligible:true}],['a']));
 assert.throws(()=>compilePoiTimes([candidate(),candidate()],['a']));
 assert.throws(()=>checkPoiTimePolicy({actualState:station()}));
});
test('multiple observable stations and a single common policy',()=>{
 assert.equal(run([station('a'),station('b')],[candidate('a'),candidate('b','node:2')]).kind,'feasible-under-assumptions');
 assert.equal(run([station('a'),station('b')]).kind,'infeasible');
 // Individually feasible actions differ for indistinguishable arrival contexts.
 const roots=[station('b',{kind:'initial',arrivedAt:0}),station('b',{kind:'walk',arrivedAt:0})];
 const actions={candidates:({context})=>[{hint:{actionId:context.kind},plan:[{kind:'walk'}],stationId:'a',readyAt:1}]};
 assert.equal(run([roots[0]],[candidate()],{actions,deadline:8}).kind,'feasible-under-assumptions');
 assert.equal(run([roots[1]],[candidate()],{actions,deadline:8}).kind,'feasible-under-assumptions');
 assert.equal(run(roots,[candidate()],{actions,deadline:8}).kind,'infeasible');
 assert.equal(run([station('a'),station('b')],[candidate()],{maxStates:1}).kind,'budget-exhausted');
 assert.equal(run([station()]).publicProposal,null);
});
