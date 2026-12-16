import test from 'node:test';
import assert from 'node:assert/strict';
import {profiles,settingsFor} from '../phase5-design/long-balance.mjs';
import {control,framesFor} from './f8-nonempty-controls.mjs';
const settings=settingsFor(profiles.find(p=>p.id==='reference'),'lookahead',2);
const c=(id,stationId)=>({candidateId:'osm:node:'+id,confirmed:false,missionEligible:false,
 associations:[{stationId,status:'explicit-research-assumption',assumptionId:'test',missionEligible:false,
 times:{exitSeconds:15,outboundSeconds:10,dwellSeconds:30,returnSeconds:10,reentrySeconds:15}}]});
const g=[c(1,'kh_gion_shijo'),c(2,'kh_gion_shijo'),c(3,'kh_gion_shijo')],r=c(4,'kh_rokujizo');
const templates=[{id:'fixture-all',candidates:[...g,r]},
 ...g.map((x,i)=>({id:'fixture-minimum-'+i,candidates:[x,r]})),
 {id:'fixture-unknown-only',candidates:[{...r,associations:[{stationId:'kh_rokujizo',status:'unknown',times:null,missionEligible:false}]}]}];
test('fixed initial-tick named public frame, positive internal selection and suppressed public output',()=>{
 for(const station of ['kh_gion_shijo','kh_rokujizo',null]){
   const x=control({settings,teamCount:2,templates,station,deadline:600});
   assert.equal(x.matchesExpectation,true);
   assert.equal(x.history.length,1);
   assert.equal(x.history[0].stations===null,station===null);
   assert.ok(x.result.m2.internalSelectedId);
   assert.ok(x.projection.every(p=>p.publicIssue.main===null&&p.notice===null));
 }
 assert.throws(()=>framesFor(settings.regionConfig.regions,'missing'));
});
test('short window and explicit root budget never promote an internal candidate',()=>{
 const short=control({settings,teamCount:2,templates,station:'kh_gion_shijo',deadline:30});
 const budget=control({settings,teamCount:2,templates,station:null,deadline:600,budget:true});
 for(const x of [short,budget]){
   assert.equal(x.matchesExpectation,true);
   assert.equal(x.result.m2.internalSelectedId,null);
   assert.ok(x.projection.every(p=>p.publicIssue.main===null&&p.notice===null));
 }
});
