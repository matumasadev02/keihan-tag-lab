import {evaluate,pairedScore,SCORE_MODELS} from "../scoring-interaction-confirmation/solve.mjs";
export function conditions(){
 const rows=[];
 for(const B of [18,21])for(const p of [.25,.75])for(const a of [.25,.75])for(const kernel of ["lossy","sticky"])for(const {id:model} of SCORE_MODELS){
  if(B===21&&!["S1_H2","S4_H3_2","S1_H3_2"].includes(model))continue;
  rows.push({B,p,a,kernel,model,method:"role50",scoreStudy:true});
 }
 return rows;
}
export function fixedLogs(){
 const logs=[];
 for(const B of [18,21]){
  function visit(log){
   const R=B-2-log.reduce((s,L)=>s+L+1,0);
   if(R<12){logs.push({B,log});return;}
   for(let x=1;x<=5;x++)for(let y=1;y<=5;y++)visit([...log,x,y]);
  }
  visit([]);
 }
 return logs.map(({B,log})=>({B,log,results:SCORE_MODELS.map(({id})=>({id,...pairedScore(log,id)}))}));
}
export function run(mode="original",tie="wait",defense=true){
 return conditions().map(c=>{
  const x=evaluate(c,mode,tie,defense,true,"paired");
  return {...c,utilityA:x.utilityA,strict:x.metrics.matchProbability[3],gap:Math.max(...x.metrics.maxReachedGap),witnesses:x.metrics.witnesses,defense:x.defense.length?Math.max(...x.defense.flatMap(d=>[d.lossA,d.lossB])):null,restrictions:x.defense,innings:x.stats.innings,captures:x.stats.captures,extra:x.metrics.byRound[2]?.reach??0,...x.metrics.score};
 });
}
export function summarize(rows){
 return SCORE_MODELS.map(({id})=>{
  const r=rows.filter(x=>x.model===id),max=f=>Math.max(...r.map(f)),min=f=>Math.min(...r.map(f));
  return {id,n:r.length,first:max(x=>Math.abs(x.utilityA-.5)),strict:max(x=>x.strict),gap:max(x=>x.gap),defense:r.every(x=>x.defense!==null)?max(x=>x.defense):null,tieMin:min(x=>x.tieMass),tieMax:max(x=>x.tieMass),absMarginMin:min(x=>x.meanAbsMargin),absMarginMax:max(x=>x.meanAbsMargin),extraMin:min(x=>x.extra),extraMax:max(x=>x.extra)};
 });
}
export function fixedSummary(logs){
 return SCORE_MODELS.map(({id},i)=>{
  const pairs=logs.map(x=>[x.results[0],x.results[i]]);
  return {id,n:pairs.length,rankChanges:pairs.filter(([a,b])=>a.utility!==b.utility).length,strictReversals:pairs.filter(([a,b])=>Math.abs(a.utility-b.utility)===1).length,ties:pairs.filter(([,b])=>b.units===0).length};
 });
}
