import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {first59Settings} from './first-59-integrated.mjs';
import {pairedSummary} from './paired-summary.mjs';
import {matchMetricRow} from './expanded-visit-report.mjs';
const {p,base,researchLoop}=first59Settings(),seeds=[100050,100051,100052,100053],station=base.starts.runner,stations=base.board.input.stations;
// Distinct start stations chosen by the public timetable's minimum direct
// ride/walk duration, not by the actual hidden state or trial results.
const near=new Map();
const add=(s,d)=>{if(s!==station)near.set(s,Math.min(near.get(s)??Infinity,d));};
for(const w of base.board.input.walks)if(w.fromStationId===station)add(w.toStationId,w.duration);
for(const tr of base.board.input.trips)for(let i=0;i<tr.stops.length;i++)if(tr.stops[i].stationId===station&&tr.stops[i].canBoard)for(let j=i+1;j<tr.stops.length;j++)if(tr.stops[j].canAlight)add(tr.stops[j].stationId,tr.stops[j].arrival-tr.stops[i].departure);
const closest=[...near].sort((a,b)=>a[1]-b[1]||(a[0]<b[0]?-1:1)).slice(0,2).map(x=>x[0]);
assert.equal(closest.length,2);
const summaries=[];
for(const teamCount of [2,3]){
 const settings={...base,starts:{runner:station,hunters:closest},facilities:stations,regionConfig:{...base.regionConfig,publicationOffsets:[60,300,900,1680,1740],observationDelaySeconds:0}};
 const cfg={...researchLoop,issueOffset:60,deadlineOffset:90,noticeOffset:120,allowThreeTeams:teamCount===3,optimizeVisits:true};
 const rows=['lookahead','avoidance'].map(runnerMode=>{
   const run=createBoardMatch({...settings,researchLoop:{...cfg,runnerMode,...(runnerMode==='avoidance'?{hunterPublicMode:'synthetic-event-regions-v1'}:{})}});
   return seeds.map(seed=>{
     const scenario={teamCount,seed,encounter:'verified'},key=JSON.stringify(scenario),r=run(scenario).result;
     const normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
     const metric=fn=>matchMetricRow({key,result:r,value:normal?fn(r.innings):null});
     if(normal){
       assert.equal(r.innings.length,teamCount);assert.equal(r.ledger.settlements.length,teamCount);
       assert.equal(new Set(r.innings.map(i=>i.runner)).size,teamCount);
       for(const i of r.innings){
         if(teamCount===3){
           const allocation=Object.values(i.allocation).reduce((n,x)=>n+BigInt(x),0n);
           assert.equal(allocation,i.reason==='capture'?2n*BigInt(settings.Q)*BigInt(i.T-i.L):0n);
         }
         for(const m of i.main)if(m.result?.status==='achieved')assert.ok(m.result.t>m.start&&m.result.t<m.deadline&&m.result.t<i.terminal);
       }
     }
     const reasons={},failures={};let forecastCalls=0,forecastWork=0;
     for(const i of r.boardInnings)for(const a of i.runnerAvoidanceActions??[]){
       assert.ok(a.allowedIds.includes(a.actionId));
       reasons[a.reason]=(reasons[a.reason]??0)+1;
       const d=a.diagnostics;
       if(d){forecastCalls+=d.forecastCalls;forecastWork+=d.forecastWork;for(const f of d.failureKinds)failures[f.kind]=(failures[f.kind]??0)+1;}
     }
     return {seed,kind:r.kind,reason:r.reason,issued:metric(is=>is.reduce((s,i)=>s+i.main.filter(m=>m.start<i.terminal).length,0)),achieved:metric(is=>is.reduce((s,i)=>s+i.main.filter(m=>m.result?.status==='achieved').length,0)),
       survival:metric(is=>is.reduce((s,i)=>s+i.L,0)),captures:metric(is=>is.filter(i=>i.reason==='capture').length),reasons,failures,forecastCalls,forecastWork};
   });
 });
 const metrics=['issued','achieved','survival','captures'];
 const summary=rows.map((trials,j)=>({runnerMode:['lookahead','avoidance'][j],normal:trials.filter(t=>t.kind==='normal').length,totals:Object.fromEntries(metrics.map(k=>[k,trials.filter(t=>t[k].state==='normal').reduce((n,t)=>n+t[k].value,0)])),
   paired:Object.fromEntries(metrics.map(k=>[k,pairedSummary(rows[0].map(t=>t[k]),trials.map(t=>t[k]))])),trials}));
 // Separate positive capture control, never include it in paired results.
 const force=createBoardMatch({...settings,starts:{runner:station,hunters:[station,closest[1]]},researchLoop:{...cfg,runnerMode:'lookahead'}})({teamCount,seed:seeds[0],encounter:'verified'}).result;
 assert.ok(force.innings.some(i=>i.reason==='capture'));
 summaries.push({teamCount,closest,summary,positiveCapture:{kind:force.kind,count:force.innings.filter(i=>i.reason==='capture').length}});
}
console.log('LONG_CAPTURE_COMPARISON '+JSON.stringify(summaries));
