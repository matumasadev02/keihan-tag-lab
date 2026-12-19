import test from 'node:test';
import assert from 'node:assert/strict';
import {rehearseReceipt,thresholds} from './phase5-final-b-analysis-gates.mjs';
import {lockedPlan} from './phase5-final-b-preflight.mjs';

test('strict benefit and inclusive harm limits',()=>{
 const check=(a,b,c,d)=>thresholds([a,b,c,d].map(x=>[x,x]));
 assert.deepEqual(check(.05,-.05,-.005,.1),{catalogue:false,hunter:false});
 assert.deepEqual(check(.06,-.05,.005,.11),{catalogue:true,hunter:true});
 assert.deepEqual(check(.06,-.051,-.006,-.1),{catalogue:false,hunter:true});
 assert.equal(check(.06,0,.006,.11).hunter,false);
 assert.equal(check(.06,0,-.006,-.101).hunter,false);
});
test('paired and stratum gates distinguish abnormal from missing',()=>{
 const {groups}=lockedPlan();
 const a=groups[0].id,b=groups.find(g=>g.teamCount===3).id;
 assert.throws(()=>rehearseReceipt({missing:[a],abnormal:[a]}));
 assert.throws(()=>rehearseReceipt({missing:[],abnormal:['bad']}));
 const held=rehearseReceipt({missing:[],abnormal:[b]});
 assert.equal(held.overall.received,1024);
 assert.equal(held.overall.conditions[0].abnormal,1);
 assert.equal(held.thresholds,null);
 const valid=rehearseReceipt({missing:[],abnormal:[a]});
 assert.equal(valid.completeSeedBlocks,127);
 assert.equal(valid.eligibleForSyntheticIntervals,true);
 assert.equal(valid.byTeam[1].groups,508);
});
