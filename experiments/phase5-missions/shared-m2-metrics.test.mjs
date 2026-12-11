import assert from 'node:assert/strict';
import {railSettings} from '../phase5-design/rail-four-condition.mjs';
import {proposeVerifiedVisit} from './verified-m2-pipeline.mjs';
const s=railSettings(),cfg=s.researchLoop,base={board:s.board,start:2,at:5,deadline:10,cap:14,slot:0,seed:42,weights:cfg.weights,targetDifficulty:500,initialStations:cfg.initialStations,inningId:'i1',runner:'A',regions:s.regionConfig.regions,frames:[],pois:[],templates:cfg.templates,strictInterior:true,includeDiagnostics:true};
let counts;
for(const method of ['M1','M2a','M2b','M2c'])for(const frames of [[],[{inningId:'i1',frame:{slot:5,teamId:'A',region:'west',observedAt:5}}]]){
 const a=proposeVerifiedVisit({...base,method,frames}),b=proposeVerifiedVisit({...base,method,frames,reuseMetrics:false});
 assert.equal(a.internalStatus,b.internalStatus);assert.deepEqual(a.publicOutput,b.publicOutput);assert.equal(a.nextSeed,b.nextSeed);
 assert.deepEqual(a.diagnostics.scored,b.diagnostics.scored);
 assert.ok(a.diagnostics.metricQueries<=b.diagnostics.metricQueries);
 if(a.diagnostics.metricQueries<b.diagnostics.metricQueries)counts={cached:a.diagnostics.metricQueries,separate:b.diagnostics.metricQueries};
}
assert.ok(counts);
console.log('SHARED_M2_METRICS '+JSON.stringify(counts));
