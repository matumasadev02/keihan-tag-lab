import assert from 'node:assert/strict';
import {proposeVerifiedVisit} from './verified-m2-pipeline.mjs';
import {checkBoardVisit} from './board-observation-policy.mjs';
import {performance} from 'node:perf_hooks';
const rows=[];
for(const n of [4,16,32,59]){
 const stations=Array.from({length:n},(_,i)=>'s'+i);
 const walks=stations.flatMap((fromStationId,i)=>[1,n-1].map(d=>({linkId:fromStationId+'-'+d,fromStationId,toStationId:stations[(i+d)%n],duration:2})));
 const board={kind:'synthetic-board-input',input:{horizon:20,stations,trips:[],walks,buffers:{initial:0,walk:1,samePlatform:1,differentPlatform:1}},competitionStations:stations};
 const base={board,at:0,deadline:5,cap:12,initialStations:['s0','s1'],history:[],maxStations:n};
 const t=performance.now(),yes=checkBoardVisit({...base,targets:['s0','s1'],earliestVisitAt:1,deadline:4});
 assert.equal(yes.kind,'feasible');
 const p={...base,slot:0,seed:42,method:'M2a',weights:[1,1,1],targetDifficulty:500,inningId:'i1',runner:'A',regions:{all:stations},frames:[],pois:[],templates:[{id:'single',kind:'visit-any',stationIds:['s0']},{id:'pair',kind:'visit-any',stationIds:['s0','s1']}],strictInterior:true,includeDiagnostics:true};
 const r=proposeVerifiedVisit(p),separate=proposeVerifiedVisit({...p,reuseMetrics:false});
 assert.ok(r.publicOutput.proposal);
 assert.deepEqual(r.publicOutput,separate.publicOutput);assert.deepEqual(r.diagnostics.scored,separate.diagnostics.scored);
 assert.equal(proposeVerifiedVisit({...p,maxStates:1}).publicOutput.proposal,null);
 assert.equal(proposeVerifiedVisit({...p,maxMetricQueries:1}).internalStatus,'budget-exhausted');
 if(n>4)assert.throws(()=>proposeVerifiedVisit({...p,maxStations:4}),TypeError);
 rows.push({stations:n,nodes:yes.nodes,candidates:r.diagnostics.scored.length,metricQueries:r.diagnostics.metricQueries,ms:performance.now()-t});
}
console.log('M2_STATION_SWEEP '+JSON.stringify(rows));
