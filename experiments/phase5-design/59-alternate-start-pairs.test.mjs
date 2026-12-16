import test from 'node:test';
import assert from 'node:assert/strict';
import {positionBeforeIssue,compareAlternateSlot,alternateStarts} from './59-alternate-start-pairs.mjs';
import {linked59Settings} from './linked-sub-59.mjs';
const position=s=>({mode:'waiting',stationId:s,until:60});
const row=s=>({inning:'i1',runner:'A',hunters:['B'],start:0,records:[],
 regionNotices:[{slot:1,region:null,observedAt:null,teamId:'A'}],
 researchProposalTraces:[{slot:0,at:1,nextSeed:42,proposal:null,internalStatus:'no-verified-candidate'}],
 events:[{team:'A',at:0,kind:'action',position:position(s)},{team:'A',at:1,kind:'action',position:position('later')}]});
test('actual position before issue excludes future and same-tick decisions',()=>{
 const a=row('a'),b=row('b');
 assert.deepEqual(positionBeforeIssue(a,1),position('a'));
 assert.equal(compareAlternateSlot(a,b,0).status,'distinct-private-position');
 assert.equal(compareAlternateSlot(a,a,0).status,'same-private-position');
 assert.equal(compareAlternateSlot(a,{...b,regionNotices:[]},0).status,'different-public-prefix');
 assert.equal(compareAlternateSlot(a,{...b,events:[]},0).status,'missing-private-position');
 assert.throws(()=>compareAlternateSlot(a,{...b,researchProposalTraces:[{...b.researchProposalTraces[0],nextSeed:43}]},0),/different generation trace/);
});
test('alternate stations are distinct in the existing synthetic region',()=>{
 const settings=linked59Settings(2,false),[a,b]=alternateStarts(settings);
 assert.notEqual(a,b);
 assert.ok(Object.values(settings.regionConfig.regions).some(g=>g.includes(a)&&g.includes(b)));
 assert.ok(settings.board.competitionStations.includes(b));
 assert.ok(!settings.starts.hunters.includes(b));
});
