import {evaluate,grid} from "../scoring-interaction-confirmation/solve.mjs";
export const variants=["D016","paired","fixedSlots","fixed2"];
export function boundaryGrid(){return grid().filter(c=>c.method==="role50");}
export function runBoundary(stop,mode="original",tie="wait"){
 if(!variants.includes(stop)||!["original","commonMiss","commonWait"].includes(mode)||!["wait","withdraw"].includes(tie))throw Error("invalid comparison");
 return boundaryGrid().map(c=>evaluate(c,mode,tie,tie==="wait",true,stop));
}
export function project(x,stop){
 const n=x.stats.innings,active=x.metrics.clock?.active??(x.B-2-x.stats.unusedTime-n),idle=x.metrics.clock?.idle??0;
 return {p:x.p,a:x.a,B:x.B,model:x.model,kernel:x.kernel,method:x.method,stop,utilityA:x.utilityA,strict:x.metrics.matchProbability[3],gap:Math.max(...x.metrics.maxReachedGap),witness:x.metrics.witnesses.find(w=>w&&w.gap===Math.max(...x.metrics.maxReachedGap))??null,defense:x.defense.length?Math.max(...x.defense.flatMap(d=>[d.lossA,d.lossB])):null,innings:n,extraProbability:x.metrics.byRound[2]?.reach??0,active,idle,unused:x.stats.unusedTime,oddTerminalMass:x.metrics.clock?.oddTerminalMass??null};
}
export function summary(rows){
 const max=k=>Math.max(...rows.map(x=>x[k])),min=k=>Math.min(...rows.map(x=>x[k])),avg=k=>rows.reduce((s,x)=>s+x[k],0)/rows.length;
 return {conditions:rows.length,strict:max("strict"),first:Math.max(...rows.map(x=>Math.abs(x.utilityA-.5))),gap:max("gap"),defense:rows.every(x=>x.defense!==null)?max("defense"):null,minInnings:min("innings"),maxInnings:max("innings"),meanInnings:avg("innings"),minExtra:min("extraProbability"),maxExtra:max("extraProbability"),meanExtra:avg("extraProbability"),meanActive:avg("active"),meanIdle:avg("idle"),meanUnused:avg("unused"),maxOddTerminalMass:rows.every(x=>x.oddTerminalMass!==null)?max("oddTerminalMass"):null};
}
