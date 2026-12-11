import assert from 'node:assert/strict';
import {createPublicVisitVerifier} from './board-observation-policy.mjs';
import {railSettings} from '../phase5-design/rail-four-condition.mjs';
import {first59Settings} from '../phase5-design/first-59-integrated.mjs';
import {convertRegionHistory} from './public-region-history.mjs';
import {proposeVerifiedVisit} from './verified-m2-pipeline.mjs';
const fixture=railSettings(),board=fixture.board,stations=board.input.stations;
let checks=0,oldNodes=0,newNodes=0;
for(const start of [2,19])for(const at of [start,start+3,start+6]){
 const input={board,start,at,cap:start+12,initialStations:['a','b'],history:[],maxStates:10000};
 const a=createPublicVisitVerifier(input),b=createPublicVisitVerifier({...input,optimize:true});
 for(const targets of [...stations.map(s=>[s]),['a','b'],['b','c'],stations])for(const delta of [2,4]){
   const args={deadline:at+delta,earliestVisitAt:at+1,targets};
   const x=a.check(args),y=b.check(args);
   assert.equal(x.kind,y.kind);assert.ok(y.nodes<=x.nodes);
   checks++;oldNodes+=x.nodes;newNodes+=y.nodes;
 }
}
assert.ok(newNodes<oldNodes);
const p=first59Settings(),{base,researchLoop:cfg}=p;
const start=base.clock.h0,at=start+1,common={board:base.board,start,at,deadline:at+30,cap:start+base.clock.T,slot:0,seed:42,method:'M2a',weights:[1,1,1],targetDifficulty:500,initialStations:cfg.initialStations,inningId:'i1',runner:'A',regions:base.regionConfig.regions,frames:[],pois:[],templates:cfg.templates,strictInterior:true,maxStations:59,eventMode:true,waitSeconds:base.clock.waitSeconds,includeDiagnostics:true};
const a=proposeVerifiedVisit(common),b=proposeVerifiedVisit({...common,optimize:true});
assert.deepEqual(a.publicOutput,b.publicOutput);assert.deepEqual(a.diagnostics.scored,b.diagnostics.scored);assert.equal(a.nextSeed,b.nextSeed);
console.log('VISIT_PRUNING '+JSON.stringify({checks,oldNodes,newNodes,realEarly:{before:a.diagnostics.totalNodes,after:b.diagnostics.totalNodes,status:b.internalStatus}}));
