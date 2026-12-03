import assert from "node:assert/strict";
import {evaluate} from "../scoring-interaction-confirmation/solve.mjs";
import {batches,conditions} from "../scoring-d018-score-sensitivity/compare.mjs";
export const batchIds=["basic","commonMiss","commonWait","withdraw","long22","long24","long26"];
const key=x=>JSON.stringify([x.B,x.p,x.a,x.kernel]);
export function runBeta(id,reference){
 assert.ok(batchIds.includes(id));
 const settings=id==="basic"?{...batches.commonMiss,mode:"original"}:batches[id];
 const grid=conditions(id==="basic"?"commonMiss":id).filter(c=>c.model==="S1_H2").map(c=>({...c,model:"S4_H3_1"}));
 const controlIds=["S1_H2","S4_H3_2"];
 const controls=Object.fromEntries(controlIds.map(m=>[m,new Map(reference.filter(x=>x.model===m).map(x=>[key(x),x]))]));
 const rows=grid.map(c=>{
  const x=evaluate(c,settings.mode,settings.tie,settings.defense,true,"paired");
  return {...c,utilityA:x.utilityA,strict:x.metrics.matchProbability[3],gap:Math.max(...x.metrics.maxReachedGap),witnesses:x.metrics.witnesses,defense:x.defense.length?Math.max(...x.defense.flatMap(d=>[d.lossA,d.lossB])):null,restrictions:x.defense,innings:x.stats.innings,captures:x.stats.captures,extra:x.metrics.byRound[2]?.reach??0,...x.metrics.score,reach:x.metrics.byRound.map(z=>z.reach),clock:x.metrics.clock,unused:x.stats.unusedTime};
 });
 const max=(arr,fn)=>Math.max(...arr.map(fn)),min=(arr,fn)=>Math.min(...arr.map(fn));
 const summary={n:rows.length,first:max(rows,x=>Math.abs(x.utilityA-.5)),strict:max(rows,x=>x.strict),gap:max(rows,x=>x.gap),defense:settings.defense?max(rows,x=>x.defense):null,tieMin:min(rows,x=>x.tieMass),tieMax:max(rows,x=>x.tieMass),marginMin:min(rows,x=>x.meanAbsMargin),marginMax:max(rows,x=>x.meanAbsMargin),maxOddMass:max(rows,x=>x.clock.oddTerminalMass),maxFourthPair:max(rows,x=>x.reach[6]??0)};
 const comparison=controlIds.map(model=>{
  const pairs=rows.map(x=>[x,controls[model].get(key(x))]);assert.ok(pairs.every(([,y])=>y));
  const metrics=["utilityA","strict","gap","tieMass","meanAbsMargin","extra","innings","captures","defense"];
  const delta=Object.fromEntries(metrics.map(k=>{
   if(pairs.every(([x,y])=>x[k]===null&&y[k]===null))return [k,null];
   assert.ok(pairs.every(([x,y])=>Number.isFinite(x[k])&&Number.isFinite(y[k])),k);
   return [k,{min:min(pairs,([x,y])=>x[k]-y[k]),max:max(pairs,([x,y])=>x[k]-y[k]),abs:max(pairs,([x,y])=>Math.abs(x[k]-y[k]))}];
  }));
  return {model,n:pairs.length,delta};
 });
 const previous=id==="basic"?reference.filter(x=>x.model==="S4_H3_1"):[],lookup=new Map(previous.map(x=>[key(x),x]));
 let overlap=0;
 for(const x of rows){const y=lookup.get(key(x));if(!y)continue;overlap++;
  for(const k of ["utilityA","strict","gap","tieMass","meanAbsMargin","extra","innings","captures","defense"])assert.ok(Math.abs(x[k]-y[k])<=1e-10,k);
 }
 assert.equal(overlap,id==="basic"?8:0);
 assert.equal(rows.length,settings.high?2:16);
 return {id,settings,rows,summary,comparison,baselineOverlap:overlap};
}
