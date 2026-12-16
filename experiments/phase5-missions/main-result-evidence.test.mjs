import test from 'node:test';
import assert from 'node:assert/strict';
import {fixtureMainSlot} from './main-slot-notice-boundary.mjs';
import {resolveFixtureResult,projectFixtureEvidenceNotice} from './main-result-evidence.mjs';

const clock={inning:'i1',s:0,T:12,hard:30,hunters:['B','C']};
const schedule={slot:0,at:0,deadline:4};
const target='fixture-main-0';
const cont=t=>({inning:'i1',verified:true,kind:'continuity',through:t,receipt:t});
const events=[0,4,6,8,10,12].map(cont);
const issue=proposal=>fixtureMainSlot({clock,schedule,events,publicStops:[],publicOutput:{slot:0,at:0,proposal}});
const issued=issue({templateId:'v',kind:'visit-any',stationIds:['a'],deadline:4});
const outcome={inning:'i1',target,id:'result1',status:'failed',cause:'fixture-deadline',
 endedAt:4,resolvedAt:5,receipt:6,verified:true};
const attribution={inning:'i1',target,outcomeId:'result1',responsibility:'non-player',
 resolvedAt:7,receipt:8,verified:true};
const inputs={issued,clock,events,publicStops:[],outcomes:[outcome],attributions:[attribution]};
const notice=(slot,overrides={})=>projectFixtureEvidenceNotice({...inputs,slot,...overrides});
const resolve=(slot,overrides={})=>resolveFixtureResult({inning:'i1',main:issued.publicIssue.main,
 issueAt:0,slot,outcomes:[outcome],attributions:[attribution],...overrides});

test('end reason and responsibility are resolved separately from received prefixes',()=>{
 assert.equal(resolve(4),null);
 assert.deepEqual(resolve(6),{status:'failed',responsibility:'undetermined'});
 assert.deepEqual(resolve(8),{status:'failed',responsibility:'non-player'});
 assert.deepEqual(resolve(8,{attributions:[{...attribution,responsibility:'player'}]}),
   {status:'failed',responsibility:'player'});
 assert.deepEqual(resolve(8,{attributions:[{...attribution,outcomeId:'other'}]}),
   {status:'failed',responsibility:'undetermined'});
 assert.deepEqual(resolve(8,{attributions:[{...attribution,resolvedAt:4}]}),
   {status:'failed',responsibility:'undetermined'});
 assert.deepEqual(resolve(8,{attributions:[attribution,{...attribution,responsibility:'player'}]}),
   {status:'failed',responsibility:'undetermined'});
});

test('outcome retries, conflicts, invalid timing and stale scopes fail safely',()=>{
 assert.deepEqual(resolve(8,{outcomes:[outcome,{...outcome,receipt:8}]}),resolve(8));
 assert.equal(resolve(8,{outcomes:[outcome,{...outcome,status:'achieved',endedAt:3}]}),null);
 assert.equal(resolve(8,{outcomes:[{...outcome,endedAt:3}]}),null);
 assert.equal(resolve(8,{outcomes:[{...outcome,status:'achieved',endedAt:4}]}),null);
 assert.equal(resolve(8,{outcomes:[{...outcome,resolvedAt:7}]}),null);
 for(const x of [{...outcome,inning:'old'},{...outcome,target:'other'},{...outcome,verified:false}])
   assert.equal(resolve(8,{outcomes:[x]}),null);
});

test('only scheduled caller projections receive allowed status, never responsibility or cause',()=>{
 assert.equal(notice(4).status,'pending');
 const known=notice(6);
 assert.equal(known.status,'failed');
 assert.deepEqual(known.recipients,['B','C']);
 assert.deepEqual(known.attributes,[]);
 assert.deepEqual(notice(8),notice(8,{attributions:[{...attribution,responsibility:'player'}]}));
 assert.equal(Object.hasOwn(known,'responsibility'),false);
 assert.equal(Object.hasOwn(known,'cause'),false);
 assert.equal(notice(8,{outcomes:[outcome,{...outcome,id:'other'}]}).status,'pending');
 assert.equal(notice(8,{events:events.filter(e=>e.through!==8)}),null);
 assert.equal(notice(8,{publicStops:[{tick:8,receipt:8}]}),null);
 assert.equal(notice(12),null);
 assert.equal(notice(8,{issued:issue(null)}),null);
 assert.equal(notice(4,{events:[...events,{...outcome,kind:'result',receipt:4,responsibility:'player',attributes:['secret']}]}).status,'pending');
});
