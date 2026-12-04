// Finite synthetic sensitivity grid, not a fitted communication model.
import {integrate} from '../event-adjudication-e4a/adapter.mjs';
import {emptyLedger} from '../event-adjudication-e3/lifecycle.mjs';
export const design={
  tickMs:[100,1000],Wsec:[0,5,10,30,60],Vsec:[1,5,15,30],
  latencyMs:{
    stable:[0,50,100,150,200,300,500,800,1200,2000],
    congested:[100,300,500,1000,2000,3000,5000,8000,12000,20000],
    outage:[100,300,700,2000,5000,10000,20000,35000,60000,90000]
  },
  validationMs:[0,200,1000,5000,20000],
  positions:{capture:{mid:50000,near:99100,edge:99900},'main-achieve':{mid:20000,near:39100,edge:39900}},
  capMs:100000,mainDeadlineMs:40000
};
export const columns=['tickMs','Wsec','Vsec','profile','kind','position','n','lateOrMissing','verificationOverrun','settled','reviewRequired','pending','correctOutcome','settledWrongOutcome','captureTimeAbsErrorMsSum','correctCaptureCount','settledAfterTerminalMsSum'];
// floor occurrence; ceil trusted receipt and verification completion on absolute clock.
// Common deterministic Cartesian sample, equal weights; no fitted probabilities.
export function trial({tickMs,Wsec,Vsec,kind,position,latencyMs,validationMs}){
  const truth=design.positions[kind][position], T=design.capMs/tickMs,W=Wsec*1000/tickMs,V=Vsec*1000/tickMs;
  const t=Math.floor(truth/tickMs),receipt=Math.ceil((truth+latencyMs)/tickMs),
    resolvedAt=Math.ceil((truth+latencyMs+validationMs)/tickMs);
  // No independently authenticated physical freeze in this scenario. Close at cap.
  const now=T+W+V,closedThrough=T+W;
  const row={gate:true,actor:kind==='capture'?'H':'R',id:'event',inning:'i',kind,
    target:kind==='capture'?null:'m',tick:t,receipt,seq:1,
    verdict:resolvedAt<=now?'verified':'pending',...(resolvedAt<=now?{resolvedAt}:{})};
  const raw=receipt<=now?[row]:[];
  const config={inning:'i',s:0,T,W,V,now,closedThrough,hard:T+W+V+1,
    runner:'R',hunters:['H'],systemActors:['S'],mainPlan:[{id:'m',start:0,deadline:design.mainDeadlineMs/tickMs}]};
  const res=integrate({match:'M',revision:'v1',config,raw,ledger:emptyLedger()});
  const late=receipt>t+W, overrun=!late&&resolvedAt>t+W+V;
  const settled=res.kind==='settled';
  const correct=settled&&(kind==='capture'?res.result.reason==='capture':res.result.main[0]?.result?.status==='achieved');
  return {lateOrMissing:+late,verificationOverrun:+overrun,settled:+settled,
    reviewRequired:+(res.kind==='review-required'),pending:+(res.kind==='pending'),
    correctOutcome:+correct,settledWrongOutcome:+(settled&&!correct),
    captureTimeAbsErrorMsSum:correct&&kind==='capture'?Math.abs(res.result.terminal*tickMs-truth):0,
    correctCaptureCount:+(correct&&kind==='capture'),
    settledAfterTerminalMsSum:settled?(now-res.result.terminal)*tickMs:0};
}
export function runGrid(){
  const rows=[];
  for(const tickMs of design.tickMs)for(const Wsec of design.Wsec)for(const Vsec of design.Vsec)
    for(const [profile,delays] of Object.entries(design.latencyMs))
      for(const [kind,positions] of Object.entries(design.positions))
        for(const position of Object.keys(positions)){
          const totals=Object.fromEntries(columns.slice(7).map(k=>[k,0]));
          for(const latencyMs of delays)for(const validationMs of design.validationMs){
            const one=trial({tickMs,Wsec,Vsec,kind,position,latencyMs,validationMs});
            for(const k of Object.keys(totals))totals[k]+=one[k];
          }
          rows.push([tickMs,Wsec,Vsec,profile,kind,position,delays.length*design.validationMs.length,...Object.values(totals)]);
        }
  return {design,columns,rows};
}
export function summarize(grid,{tickMs,Wsec,Vsec}){
  const ix=Object.fromEntries(grid.columns.map((k,i)=>[k,i]));
  const totals={};
  for(const row of grid.rows){
    if(row[0]!==tickMs||row[1]!==Wsec||row[2]!==Vsec)continue;
    const profile=row[ix.profile],a=totals[profile]??={n:0,lateOrMissing:0,verificationOverrun:0,settled:0,reviewRequired:0,pending:0,correctOutcome:0,settledWrongOutcome:0,captureTimeAbsErrorMsSum:0,correctCaptureCount:0,settledAfterTerminalMsSum:0};
    for(const k of Object.keys(a))a[k]+=row[ix[k]];
  }
  return totals;
}
