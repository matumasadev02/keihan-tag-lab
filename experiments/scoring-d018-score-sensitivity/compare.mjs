import {evaluate} from "../scoring-interaction-confirmation/solve.mjs";
export const models=["S1_H2","S4_H3_2","S1_H3_2"];
export const batches={
 commonMiss:{mode:"commonMiss",tie:"wait",defense:true,budgets:[18,21],high:false},
 commonWait:{mode:"commonWait",tie:"wait",defense:true,budgets:[18,21],high:false},
 withdraw:{mode:"original",tie:"withdraw",defense:false,budgets:[18,21],high:false},
 long22:{mode:"original",tie:"wait",defense:true,budgets:[22],high:true},
 long24:{mode:"original",tie:"wait",defense:true,budgets:[24],high:true},
 long26:{mode:"original",tie:"wait",defense:false,budgets:[26],high:true}
};
export function conditions(id){
 const batch=batches[id];if(!Object.hasOwn(batches,id))throw Error("unknown batch");
 const rows=[];
 for(const B of batch.budgets)for(const p of batch.high?[.75]:[.25,.75])for(const a of batch.high?[.75]:[.25,.75])for(const kernel of ["lossy","sticky"])for(const model of models)rows.push({B,p,a,kernel,model,method:"role50",scoreStudy:true});
 return rows;
}
export function run(id){
 const rows=conditions(id).map(c=>{
  const {mode,tie,defense}=batches[id],x=evaluate(c,mode,tie,defense,true,"paired");
  return {...c,utilityA:x.utilityA,strict:x.metrics.matchProbability[3],gap:Math.max(...x.metrics.maxReachedGap),witnesses:x.metrics.witnesses,defense:x.defense.length?Math.max(...x.defense.flatMap(d=>[d.lossA,d.lossB])):null,restrictions:x.defense,innings:x.stats.innings,captures:x.stats.captures,extra:x.metrics.byRound[2]?.reach??0,...x.metrics.score,reach:x.metrics.byRound.map(z=>z.reach),clock:x.metrics.clock,unused:x.stats.unusedTime};
 });
 return {id,settings:batches[id],rows,summary:summarize(rows)};
}
export function summarize(rows){
 return models.map(model=>{
 const r=rows.filter(x=>x.model===model),max=f=>Math.max(...r.map(f)),min=f=>Math.min(...r.map(f));
 return {model,n:r.length,first:max(x=>Math.abs(x.utilityA-.5)),strict:max(x=>x.strict),gap:max(x=>x.gap),defense:r.every(x=>x.defense!==null)?max(x=>x.defense):null,tieMin:min(x=>x.tieMass),tieMax:max(x=>x.tieMass),absMarginMin:min(x=>x.meanAbsMargin),absMarginMax:max(x=>x.meanAbsMargin),maxInnings:max(x=>x.reach.length),maxThirdPair:max(x=>x.reach[4]??0),maxFourthPair:max(x=>x.reach[6]??0),maxOddMass:max(x=>x.clock.oddTerminalMass)};
 });
}
export function compareBaseline(rows,base){
 const key=x=>JSON.stringify([x.B,x.p,x.a,x.kernel,x.model]);
 const lookup=new Map(base.map(x=>[key(x),x]));
 return models.map(model=>{
 const r=rows.filter(x=>x.model===model).map(x=>[x,lookup.get(key(x))]);if(r.some(([,b])=>!b))throw Error("missing baseline");
 const max=f=>Math.max(...r.map(f));
 return {model,n:r.length,utilityDelta:max(([x,b])=>Math.abs(x.utilityA-b.utilityA)),tieDelta:max(([x,b])=>Math.abs(x.tieMass-b.tieMass)),marginDelta:max(([x,b])=>Math.abs(x.meanAbsMargin-b.meanAbsMargin)),extraDelta:max(([x,b])=>Math.abs(x.extra-b.extra)),strictDelta:max(([x,b])=>Math.abs(x.strict-b.strict))};
 });
}
