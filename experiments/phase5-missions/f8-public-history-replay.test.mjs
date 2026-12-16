import test from 'node:test';
import assert from 'node:assert/strict';
import {profiles,settingsFor} from '../phase5-design/long-balance.mjs';
import {shadowSlot} from './f8-public-history-replay.mjs';

test('real 59-station board, received history, negative POI and empty controls remain unissued',()=>{
 const settings=settingsFor(profiles.find(p=>p.id==='reference'),'lookahead',2);
 const station=settings.board.competitionStations[0];
 const regions=settings.regionConfig.regions;
 const region=Object.keys(regions).find(k=>regions[k].includes(station));
 const input={board:settings.board,at:1,start:0,cap:settings.clock.T,deadline:31,slot:0,seed:42,
   initialStations:[station],waitSeconds:settings.clock.waitSeconds,inningId:'i1',runner:'A',regions,
   frames:[{inningId:'i1',frame:{slot:1,teamId:'A',region,observedAt:0}}]};
 const templates=[{id:'fixture-unknown-only',candidates:[{candidateId:'osm:node:1',confirmed:false,missionEligible:false,
   associations:[{stationId:station,status:'unknown',times:null,missionEligible:false}]}]}];
 const a=shadowSlot(input,templates);
 assert.equal(a.evidence.historyCount,1);
 assert.equal(a.evidence.pairedProjectionEqual,true);
 assert.equal(a.evidence.m2.internalSelectedId,null);
 assert.equal(a.publicOutput.proposal,null);
 assert.equal(a.evidence.emptyStatus,'no-verified-candidate');
 assert.deepEqual(a,shadowSlot({...input,actualState:{stationId:'secret'}},templates));
 assert.throws(()=>shadowSlot({...input,frames:[{inningId:'i1',frame:{slot:2,teamId:'A',region,observedAt:0}}]},templates));
});
