import assert from 'node:assert/strict';
import {profiles,runBalanceCase,settingsFor} from './long-balance.mjs';
import {pairedSummary} from './paired-summary.mjs';
import {validateResearchLoop,createResearchInning} from '../../engine/phase4-baseline/research-loop.mjs';
const profile=profiles.find(p=>p.id==='reference'),settings=settingsFor(profile,'avoidance',2);
const setup=budget=>validateResearchLoop({...settings,mainMission:null,mainNoticeOffsets:null,researchLoop:{...settings.researchLoop,maxStates:1,...(budget===undefined?{}:{maxPredictionStates:budget})}});
const start=settings.clock.h0;
const input={at:start+60,history:[]};
const implicit=createResearchInning(setup(),start,['B']).hunterEstimators.get('B').estimate(input);
const explicit=createResearchInning(setup(10000),start,['B']).hunterEstimators.get('B').estimate(input);
assert.equal(implicit.kind,'budget-exhausted');assert.equal(explicit.kind,'estimated-belief');
const configs=[{id:'reference',options:{}},...([10000,20000,50000].map(maxPredictionStates=>({id:'aggregate-'+maxPredictionStates,options:{aggregatePredictionContext:true,maxPredictionStates}})))];
// Keep the automatic regression within its five-minute job limit.
// Use --full for the complete 16-match development comparison on Colab/WSL.
const full=process.argv.includes('--full'),teams=full?[2,3]:[2],seeds=full?[100056,100057]:[100056];
const rows=[];
for(const teamCount of teams)for(const seed of seeds)for(const c of configs){
 const row=runBalanceCase({profile,mode:'avoidance',teamCount,seed,predictionOptions:c.options});
 if(row.metrics.issued.state==='normal')assert.ok(row.metrics.achieved.value<=row.metrics.issued.value);
 rows.push({id:c.id,...row});
}
assert.equal(rows.length,teams.length*seeds.length*configs.length);
assert.ok(rows.some(r=>r.metrics.issued.value>0&&r.metrics.achieved.value>0));
const summary=[];
for(const teamCount of teams)for(const c of configs){
 const trials=rows.filter(r=>r.teamCount===teamCount&&r.id===c.id),control=rows.filter(r=>r.teamCount===teamCount&&r.id==='reference');
 const sum=k=>trials.reduce((n,r)=>n+r[k],0),metrics=['issued','achieved','survival','captures'];
 const paired=Object.fromEntries(metrics.map(k=>[k,pairedSummary(control.map(r=>r.metrics[k]),trials.map(r=>r.metrics[k]))]));
 summary.push({teamCount,id:c.id,normal:trials.filter(r=>r.metrics.issued.state==='normal').length,
 totals:Object.fromEntries(metrics.map(k=>[k,trials.filter(r=>r.metrics[k].state==='normal').reduce((n,r)=>n+r.metrics[k].value,0)])),
 paired:Object.fromEntries(Object.entries(paired).map(([k,v])=>[k,{pairs:v.completePairs,mean:v.meanDifference}])),
 budgetFailures:trials.reduce((n,r)=>n+(r.failures['budget-exhausted']??0),0),forecastCalls:sum('forecastCalls'),forecastWork:sum('forecastWork'),
 elapsedMs:trials.reduce((n,r)=>n+r.measurements.elapsedMs,0),processMaxRssKiB:Math.max(...trials.map(r=>r.measurements.processMaxRssKiB))});
}
console.log('INTEGRATED_PREDICTION_BUDGET '+JSON.stringify({full,summary,rows:rows.map(({audit,...r})=>r)}));
