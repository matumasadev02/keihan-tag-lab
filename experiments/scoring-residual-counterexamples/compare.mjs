import {grid,evaluate} from "../scoring-interaction-confirmation/solve.mjs";
export function residualGrid(){
 return grid().filter(x=>x.method==="role50").flatMap(x=>[x,{...x,method:"extra10"}]);
}
export function runResidual(mode="original",tie="wait"){
 if(!["original","commonMiss","commonWait"].includes(mode)||!["wait","withdraw"].includes(tie))throw Error("invalid variant");
 return residualGrid().map(c=>evaluate(c,mode,tie,tie==="wait",true));
}
export function summarize(rows){
 return ["role50","extra10"].map(method=>{
 const a=rows.filter(x=>x.method===method);
 const max=f=>a.reduce((best,x)=>f(x)>f(best)?x:best);
 const metrics={strict:x=>x.metrics.matchProbability[3],first:x=>Math.abs(x.utilityA-.5),gap:x=>Math.max(...x.metrics.maxReachedGap),defense:x=>Math.max(0,...x.defense.flatMap(d=>[d.lossA,d.lossB]))};
 return {method,n:a.length,defenseComputed:a.every(x=>x.defense.length===5),...Object.fromEntries(Object.entries(metrics).filter(([k])=>k!=="defense"||a.every(x=>x.defense.length===5)).map(([k,f])=>{const x=max(f);return [k,{value:f(x),condition:{p:x.p,a:x.a,B:x.B,model:x.model,kernel:x.kernel},...(k==="gap"?{witness:x.metrics.witnesses.find(w=>w&&w.gap===f(x)),matchProbability:x.metrics.matchProbability[3],defense:x.defense}:{} )}]}))};
 });
}
