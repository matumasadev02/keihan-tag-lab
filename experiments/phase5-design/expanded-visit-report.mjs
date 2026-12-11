import {runVisitMatrix} from './visit-matrix-report.mjs';
import {compareVisitFixtures} from './visit-paired-integration.mjs';
import {pairedSummary} from './paired-summary.mjs';
import {pathToFileURL} from 'node:url';
export function runExpandedVisit(){
 const {board,cap}=runVisitMatrix(),cases=[];
 for(const [startStation,target,sampleAt] of [['a','c',8],['a','c',7],['b','c',8],['d','c',8]])
 for(let seed=100010;seed<100018;seed++)for(const maxNodes of [1,1000])
 cases.push({id:JSON.stringify([startStation,target,sampleAt,seed,maxNodes]),startStation,target,sampleAt,seed,maxNodes,maxDepth:8});
 const r=compareVisitFixtures({board,cap,cases});
 const strata=[1,1000].map(maxNodes=>{
   const rows=r.results.filter(x=>JSON.parse(x.key)[7]===maxNodes);
   const sides=p=>rows.map(x=>({key:x.key,state:'normal',value:Number(x[p].achieved)}));
   return {maxNodes,summary:pairedSummary(sides('control'),sides('treatment'))};
 });
 return {schema:'phase5-expanded-visit-v1',board,cap,cases,...r,strata,
   achieved:{P02:r.results.filter(x=>x.control.achieved).length,C1:r.results.filter(x=>x.treatment.achieved).length}};
}
// Adapter for the status convention of existing mission-metrics/run.mjs.
// Caller provides a verified common-condition key and a match-level metric;
// no result is derived from incomplete innings here.
export function matchMetricRow({key,result,value}){
 if(typeof key!=='string'||!key||!result||!Array.isArray(result.timeline))throw new TypeError('match result');
 const state=result.timeline.some(e=>e.kind==='settlement'&&e.status==='exception')?'exception':
   result.kind==='normal'?'normal':['review-required','blocked'].includes(result.kind)?'pending':'failed';
 if(state==='normal'&&!Number.isFinite(value))throw new TypeError('normal metric missing');
 if(state!=='normal'&&value!==null)throw new TypeError('non-normal metric');
 return {key,state,value};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runExpandedVisit(),null,2));
