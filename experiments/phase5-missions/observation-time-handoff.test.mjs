import assert from 'node:assert/strict';
import {test} from 'node:test';
import {candidatesFor,parseCases} from './observation-time-handoff.mjs';
const path=(startNodeId,out,back)=>({startNodeId,poiNodeId:5,roundTripResearchPath:true,outbound:{assumedWalkSeconds:out},returnRoute:{assumedWalkSeconds:back}});
const fixture={stationId:'a',starts:[1,2],selected:[{poiNodeId:5}],pairs:[path(1,12.1,13.2),path(2,20.2,19.1)]};
test('all recorded starts use independent conservative maxima; designated start is explicit',()=>{
 const [c]=candidatesFor([fixture],{},true);
 assert.equal(c.candidateId,'osm:node:5');
 assert.equal(c.missionEligible,false);
 assert.deepEqual(c.associations[0].times,{exitSeconds:15,outboundSeconds:21,dwellSeconds:30,returnSeconds:20,reentrySeconds:15});
 assert.equal(candidatesFor([fixture],{a:1},true)[0].associations[0].times.outboundSeconds,13);
 assert.throws(()=>candidatesFor([fixture],{a:3},true));
});
test('missing paths and unknown permission remain unavailable by default',()=>{
 assert.equal(candidatesFor([fixture])[0].associations[0].status,'unknown');
 assert.equal(candidatesFor([{...fixture,pairs:[fixture.pairs[0]]}],{},true)[0].associations[0].times,null);
 assert.equal(candidatesFor([{...fixture,pairs:[path(1,601,10),fixture.pairs[1]]}],{},true)[0].associations[0].times,null);
 assert.throws(()=>candidatesFor([fixture,fixture]));
 assert.throws(()=>parseCases({schema:'wrong'}));
});
