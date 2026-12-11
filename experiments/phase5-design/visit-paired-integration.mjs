// Solo synthetic visit units, not matches. Reuse the paired arithmetic
// without claiming match-level effects or uncertainty.
import {runFixedVisit} from '../phase5-policy/fixed-visit-comparison.mjs';
import {pairedSummary} from './paired-summary.mjs';
export function compareVisitFixtures({board,cap,cases}){
 if(!Array.isArray(cases))throw new TypeError('visit cases');
 const seen=new Set(),control=[],treatment=[],results=[];
 for(const c of cases){
   if(!c||typeof c.id!=='string'||!c.id||seen.has(c.id))throw new TypeError('unique fixture id');
   seen.add(c.id);
   const {id,startStation,target,seed,sampleAt,maxDepth=5,maxNodes=1000}=c;
   const key=JSON.stringify([id,startStation,target,seed,sampleAt,cap,maxDepth,maxNodes]);
   const common={board,cap,startStation,target,seed,sampleAt,maxDepth,maxNodes};
   const a=runFixedVisit({...common,policy:'P02'}),b=runFixedVisit({...common,policy:'C1'});
   control.push({key,state:'normal',value:Number(a.achieved)});
   treatment.push({key,state:'normal',value:Number(b.achieved)});
   results.push({key,control:a,treatment:b});
 }
 results.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
 return {unit:'solo-visit-fixture',metric:'station-presence-at-sample',summary:pairedSummary(control,treatment),results};
}
