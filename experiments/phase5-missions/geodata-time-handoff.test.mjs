import assert from 'node:assert/strict';
import {test} from 'node:test';
import {unknownTimes,fixture} from './geodata-time-handoff.mjs';
import {compilePoiTimes} from './poi-time-policy.mjs';
test('unknown route cannot become duration',()=>{
 const a={stationId:'jr_kyoto',routeStatus:'unknown-connection',distanceM:null,assumedWalkSeconds:null,missionEligible:false};
 const c={candidateId:'node:1',confirmed:false,missionEligible:false,stationAssociations:[a]};
 const f={missionEligible:false,publicProposal:null,candidates:[c]};
 assert.equal(compilePoiTimes(unknownTimes(f),['jr_kyoto']).size,0);
 assert.throws(()=>unknownTimes({...f,candidates:[{...c,stationAssociations:[{...a,distanceM:0}]}]}));
 const m=compilePoiTimes(fixture(),['jr_kyoto','jr_takatsuki']);
 assert.equal(m.size,2);
 assert.equal(m.get('jr_kyoto')[0].totalSeconds,120);
});
