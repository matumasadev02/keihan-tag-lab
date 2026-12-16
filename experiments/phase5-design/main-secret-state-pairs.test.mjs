import test from 'node:test';
import assert from 'node:assert/strict';
import {smallPair,comparePublicSlot} from './main-secret-state-pairs.mjs';
test('actual distinct station trajectories, same public prefix: positive and empty slots',()=>{
 for(const empty of [false,true]){
   const r=smallPair(empty);
   assert.equal(r.rows.length,4);
   assert.ok(r.rows.every(x=>x.status==='distinct-private-history'&&x.privateHistoryHashes[0]!==x.privateHistoryHashes[1]));
   assert.ok(r.rows.every(x=>empty?x.proposal===null:x.proposal!==null));
   assert.equal(r.noticeEquality,true);
 }
});
test('noncomparable arms never count as a passing paired leak check',()=>{
 const a={inning:'i1',runner:'A',hunters:['B'],start:0,records:[],events:[],regionNotices:[{slot:1,region:'west'}],
   researchProposalTraces:[{slot:0,at:1,nextSeed:42,proposal:null}]};
 assert.equal(comparePublicSlot(a,{...a,runner:'B'},0).status,'not-aligned');
 assert.equal(comparePublicSlot(a,{...a,researchProposalTraces:[]},0).status,'not-reached');
 assert.equal(comparePublicSlot(a,{...a,regionNotices:[{slot:1,region:'east'}]},0).status,'different-public-prefix');
 assert.equal(comparePublicSlot(a,a,0).status,'same-private-history');
 assert.throws(()=>comparePublicSlot(a,{...a,researchProposalTraces:[{...a.researchProposalTraces[0],nextSeed:43}]},0),/different generation trace/);
});
