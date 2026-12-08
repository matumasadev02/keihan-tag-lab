import {aggregateSlices,summarizeRows} from "./aggregate.mjs";
const canonical=x=>x===null||typeof x!=="object"?JSON.stringify(x):Array.isArray(x)?"["+x.map(canonical).join(",")+"]":"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}";
const check=(a,b,label)=>{if(canonical(a)!==canonical(b))throw Error(label)};
export function integrate(stations,records){
 const ids=[...stations].sort();
 if(ids.length!==59||new Set(ids).size!==59||records.length!==9)throw Error("unexpected board or record count");
 const {options,startTime,maxExclusions}=records[4],totalPairs=ids.length*(ids.length-1);
 const reduced=p=>({complete:p.complete,totalPairs:p.totalPairs,coveredPairs:p.coveredPairs,missingOffsets:p.missingOffsets,metrics:p.metrics,byOrigin:p.byOrigin.filter(x=>x.metrics.pairs>0)});
 const all=[];
 for(const name of ["RHK","ALL"]){
  const slices=[];
  for(const [i,rec] of records.entries()){
   check(rec.options,options,"options mismatch");check(rec.maxExclusions,maxExclusions,"maxExclusions mismatch");
   if(rec.startTime!==undefined)check(rec.startTime,startTime,"start mismatch");
   const result=rec.results.find(x=>x.name===name);if(!result)throw Error("case missing");
   if(i<3){
    for(const origin of new Set(result.rows.map(r=>r.origin))){
     const rows=result.rows.filter(r=>r.origin===origin).map(({startTime:t,...rest})=>{if(t!==undefined)check(t,startTime,"row start mismatch");return rest}).sort((a,b)=>a.destination<b.destination?-1:a.destination>b.destination?1:0);
     slices.push({status:"unadopted experimental comparison",name,options,startTime,maxExclusions,offset:ids.indexOf(origin)*(ids.length-1),count:ids.length-1,totalPairs,metrics:summarizeRows(rows),rows});
    }
    if(i>0)check(summarizeRows(result.rows),result.metrics,"sample metrics mismatch");
   }else if(i<6){
    slices.push(...result.newSlices);check(reduced(aggregateSlices(ids,slices)),result.pooled,"prior pooled mismatch "+i);
   }else{
    const part=aggregateSlices(ids,result.slices);check(part.metrics,result.metrics,"partition metrics mismatch");check(part.coveredPairs,result.coveredPairs,"partition coverage mismatch");slices.push(...result.slices);
   }
  }
  all.push(aggregateSlices(ids,slices,{requireComplete:true}));
 }
 const paired={baselineALLFaster:0,baselineRHKFaster:0,baselineEqual:0,alternativeALLFaster:0,alternativeRHKFaster:0,alternativeEqual:0};
 const delta={ALLLower:0,RHKLower:0,equal:0};
 for(let i=0;i<totalPairs;i++){
  const a=all[0].rows[i],b=all[1].rows[i];check([a.origin,a.destination],[b.origin,b.destination],"OD mismatch");
  if([a.baselineSeconds,b.baselineSeconds,a.bestDelaySeconds,b.bestDelaySeconds].some(x=>x===null))throw Error("unexpected unreachable");
  paired[a.baselineSeconds>b.baselineSeconds?"baselineALLFaster":a.baselineSeconds<b.baselineSeconds?"baselineRHKFaster":"baselineEqual"]++;
  const x=a.baselineSeconds+a.bestDelaySeconds,y=b.baselineSeconds+b.bestDelaySeconds;
  paired[x>y?"alternativeALLFaster":x<y?"alternativeRHKFaster":"alternativeEqual"]++;
  delta[a.bestDelaySeconds>b.bestDelaySeconds?"ALLLower":a.bestDelaySeconds<b.bestDelaySeconds?"RHKLower":"equal"]++;
 }
 return {status:"full-board experimental aggregation; not adopted",options,startTime,maxExclusions,results:all.map(({name,...p})=>({name,...reduced(p)})),pairedAbsoluteSeconds:paired,pairedAdditionalDelay:delta};
}
