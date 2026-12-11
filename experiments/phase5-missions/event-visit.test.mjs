import assert from 'node:assert/strict';
import {createPublicVisitVerifier} from './board-observation-policy.mjs';
import {proposeVerifiedVisit} from './verified-m2-pipeline.mjs';
import {railSettings} from '../phase5-design/rail-four-condition.mjs';
const s=railSettings(),board=s.board,stations=board.input.stations;
let checks=0,referenceNodes=0,eventNodes=0;
for(const start of [2,19])for(const offset of [0,3,6]){
 const at=start+offset,common={board,start,at,cap:start+12,initialStations:['a','b'],history:[],eventMode:true};
 const a=createPublicVisitVerifier(common),b=createPublicVisitVerifier({...common,longVisitMode:true});
 for(const targets of [...stations.map(x=>[x]),['a','b'],['b','c'],stations])for(const delta of [2,4]){
   const p={deadline:at+delta,earliestVisitAt:at+1,targets};
   const x=a.check(p),y=b.check(p);
   assert.equal(x.kind,y.kind);
   checks++;referenceNodes+=x.nodes;eventNodes+=y.nodes;
 }
}
assert.ok(eventNodes<referenceNodes);
const base={board,start:2,at:5,deadline:10,cap:14,slot:0,seed:42,method:'M2a',weights:[1,1,1],targetDifficulty:500,initialStations:['a','b'],inningId:'i1',runner:'A',regions:s.regionConfig.regions,frames:[],pois:[],templates:s.researchLoop.templates,strictInterior:true,eventMode:true,includeDiagnostics:true};
const a=proposeVerifiedVisit(base),b=proposeVerifiedVisit({...base,longVisitMode:true});
assert.deepEqual(a.publicOutput,b.publicOutput);assert.equal(a.nextSeed,b.nextSeed);assert.deepEqual(a.diagnostics.scored,b.diagnostics.scored);
const capped=createPublicVisitVerifier({board,start:2,at:5,cap:14,initialStations:['a','b'],history:[],eventMode:true,longVisitMode:true});
assert.equal(capped.check({deadline:10,targets:['c'],maxStates:1}).kind,'budget-exhausted');
console.log('EVENT_VISIT_EQUIVALENCE '+JSON.stringify({checks,referenceNodes,eventNodes,proposal:b.internalStatus}));
