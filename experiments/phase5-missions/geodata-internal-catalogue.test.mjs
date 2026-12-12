import assert from 'node:assert/strict';
import {test} from 'node:test';
import {collectGeodataCandidates} from './geodata-internal-catalogue.mjs';
const h='a'.repeat(64),s=Array.from({length:59},(_,i)=>'s'+i);
const row={osmType:'node',osmId:1,missionEligible:false,attributeStatus:'matched-hint',routeStatus:'reached-research-only',stationConnectionStatus:'unknown',distanceM:12,assumedWalkSeconds:10,startHint:{stationOwnership:'unknown'},researchAssumption:'adjacent hint'};
const group=(stationId,results=[row])=>({stationId,results,missionEligible:false,untestedMatches:0,resultTruncated:false});
const run=groups=>collectGeodataCandidates({report:{schema:'phase5-integrated-route-query-v1',status:'research-only',missionEligible:false,snapshotId:h,inputSha256:{points:h},groups},stationIds:s,expectedSnapshotId:h,expectedInputSha256:{points:h}});
test('one typed candidate across stations, no public proposal',()=>{
 const r=run([group('s1'),group('s0')]);
 assert.equal(r.candidates.length,1);
 assert.deepEqual(r.candidates[0].stationAssociations.map(x=>x.stationId),['s0','s1']);
 assert.equal(r.candidates[0].confirmed,false);
 assert.equal(r.publicProposal,null);
});
test('unknowns, truncation, invalid inputs',()=>{
 const u={...row,routeStatus:'unknown-connection',distanceM:null,assumedWalkSeconds:null};
 const r=run([{...group('s0',[u]),untestedMatches:4}]);
 assert.equal(r.status,'incomplete-research-catalogue');
 assert.equal(r.candidates[0].stationAssociations[0].distanceM,null);
 for(const g of [group('s0',[row,row]),group('bad'),group('s0',[{...row,missionEligible:true}]),group('s0',[{...u,distanceM:0}])])assert.throws(()=>run([g]));
});
