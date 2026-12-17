import test from 'node:test';
import assert from 'node:assert/strict';
import {compareOrdinary,startPairs} from './ordinary-public-positive-pairs.mjs';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
const row=(s,proposal={templateId:'ab',kind:'visit-any',stationIds:['a','b'],deadline:601})=>({
 inning:'i1',runner:'A',hunters:['B'],start:300,records:[],mainNotices:[],
 regionNotices:[{slot:301,region:'west',observedAt:301,teamId:'A'}],
 researchProposalTrace:{at:1,nextSeed:42,proposal,internalStatus:proposal?'proposed':'no-verified-candidate'},
 events:[{team:'A',kind:'action',at:300,position:{mode:'waiting',stationId:s,until:360}}]});
test('positive and null control require ordinary equal frame and distinct actual position',()=>{
 const a=row('a'),b=row('b');
 assert.equal(compareOrdinary(a,b).status,'distinct-observed-issued');
 assert.equal(compareOrdinary(row('a',null),row('b',null)).status,'distinct-observed-null');
 assert.equal(compareOrdinary(a,a).status,'same-private-position');
 const unknown=x=>({...x,regionNotices:[{slot:301,region:null,observedAt:null,teamId:'A'}]});
 assert.equal(compareOrdinary(unknown(a),unknown(b)).status,'missing-observation');
 assert.equal(compareOrdinary(a,unknown(b)).status,'different-public-prefix');
 assert.equal(compareOrdinary(a,{...b,records:[{}]}).status,'claim-outside-scope');
 assert.throws(()=>compareOrdinary(a,row('b',null)),/different generation trace/);
});
test('two disjoint predetermined same-region pairs from the fixed 59-station board',()=>{
 for(const teamCount of [2,3]){
   const g=planGroups().find(g=>g.profile==='reference'&&g.teamCount===teamCount&&g.seed===100054);
   const s=settingsForCondition(g,{catalogueMode:'expanded',hunterMode:'baseline'});
   const pairs=startPairs(s);
   assert.equal(pairs.length,2);assert.equal(new Set(pairs.flat()).size,4);
   for(const pair of pairs){
     assert.ok(Object.values(s.regionConfig.regions).some(xs=>pair.every(x=>xs.includes(x))));
     assert.ok(pair.every(x=>s.board.competitionStations.includes(x)&&!s.starts.hunters.includes(x)));
   }
 }
});
