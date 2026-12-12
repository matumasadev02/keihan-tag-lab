// B design pilot. Reserved seeds may be enumerated, never executed here.
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {profiles,settingsFor} from './long-balance.mjs';

export const conditions=['fixed','expanded'].flatMap(catalogueMode=>['baseline','belief'].map(hunterMode=>({catalogueMode,hunterMode})));
export const protocol=Object.freeze({schema:'phase5-b-pilot-v1',finalLocked:true,development:{first:100054,count:8},reserved:{first:200000,count:128},profiles:profiles.map(p=>({...p})),teams:[2,3],conditions,runnerMode:'public-greedy',window:600,encounter:'verified',prediction:{aggregatePredictionContext:true,maxPredictionStates:20000},catalogueNodes:50000,metricNodes:50000});
export function planGroups(split='development'){
 if(!['development','reserved'].includes(split))throw TypeError('split');
 const pool=protocol[split],groups=[];
 for(let p=0;p<profiles.length;p++)for(const teamCount of protocol.teams){
   const orders=teamCount===2?['AB','BA']:['ABC','BCA','CAB'];
   for(let i=0;i<pool.count;i++){
     const seed=pool.first+i,k=(i+p*2+teamCount)%(3*orders.length);
     const controls={allocation:teamCount===2?'fixed':'cycle-forward',rngOrder:orders[k%orders.length],phaseOffset:[0,120,240][Math.floor(k/orders.length)]};
     groups.push({id:[split,profiles[p].id,teamCount,seed].join('-'),split,profile:profiles[p].id,teamCount,seed,controls,conditions:conditions.map(c=>({...c}))});
   }
 }
 return groups;
}
export const protocolHash=createHash('sha256').update(JSON.stringify({protocol,development:planGroups(),reserved:planGroups('reserved')})).digest('hex');
const sum=(xs,f)=>xs.reduce((a,x)=>a+f(x),0);
const fraction=s=>{if(typeof s!=='string'||!/^\d+\/\d+$/.test(s))throw Error('invalid base score');const [n,d]=s.split('/').map(Number);if(!d||!Number.isFinite(n/d))throw Error('invalid base score');return n/d;};

export function settingsForCondition(g,c){
 const settings=settingsFor(profiles.find(p=>p.id===g.profile),protocol.runnerMode,g.teamCount);
 Object.assign(settings.researchLoop,{...c,...protocol.prediction,maxCatalogueNodes:protocol.catalogueNodes,maxMetricNodes:protocol.metricNodes});
 return settings;
}
export function runGroup(g){
 const canonical=planGroups().find(x=>x.id===g.id);
 if(!canonical||JSON.stringify(canonical)!==JSON.stringify(g))throw Error('unplanned development group; final locked');
 return g.conditions.map(condition=>{
   const settings=settingsForCondition(g,condition),begin=performance.now();
   const r=createBoardMatch(settings)({teamCount:g.teamCount,seed:g.seed,encounter:'verified',researchControls:g.controls}).result;
   const normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
   const innings=r.innings.map((i,j)=>{
     const b=r.boardInnings[j],trace=b.researchProposalTrace;
     const issued=i.main.filter(m=>m.start<i.terminal).length,achieved=i.main.filter(m=>m.result?.status==='achieved').length;
     if(achieved>issued||issued&&!trace?.proposal)throw Error('invalid mission evidence');
     if((b.runnerAvoidanceActions??[]).some(a=>!a.allowedIds.includes(a.actionId)))throw Error('illegal runner choice');
     if(normal&&g.teamCount===3&&Object.values(i.allocation).reduce((a,v)=>a+BigInt(v),0n)!==BigInt(i.reason==='capture'?2*settings.Q*(settings.clock.T-i.L):0))throw Error('allocation conservation');
     return {inning:i.inning,runner:i.runner,hunters:i.hunters??[i.hunter],start:b.start,L:i.L,T:i.T,reason:i.reason,issued,achieved,proposalStatus:trace?.internalStatus??'not-reached',score:i.score,...(g.teamCount===3?{allocation:i.allocation,hunterStations:b.hunterStations}:{})};
   });
   if(normal&&(innings.length!==g.teamCount||new Set(innings.map(i=>i.runner)).size!==g.teamCount))throw Error('role count');
   if(normal&&g.teamCount===3)for(const t of 'ABC'){
     if(JSON.stringify(innings.filter(i=>i.runner!==t).map(i=>i.hunterStations[t]).sort())!==JSON.stringify([...settings.starts.hunters].sort()))throw Error('unbalanced hunter stations');
   }
   const hunterReasons={};for(const i of r.boardInnings)for(const a of i.researchActions??[])hunterReasons[a.reason]=(hunterReasons[a.reason]??0)+1;
   // Explicit common research scale, not a change to the two-team score.
   const hunterPoints=normal?(g.teamCount===2?settings.Q*sum(innings,i=>fraction(i.score.hunter)):sum(Object.values(r.hunterTotals),Number)/r.scoreUnitDenominator):null;
   const metrics=normal?{issued:sum(innings,i=>i.issued)/g.teamCount,achieved:sum(innings,i=>i.achieved)/g.teamCount,survival:sum(innings,i=>i.L)/sum(innings,i=>i.T),captures:sum(innings,i=>+(i.reason==='capture'))/g.teamCount,hunterPoints}:null;
   return {condition,normal,kind:r.kind,reason:r.reason,innings,metrics,hunterReasons,elapsedMs:performance.now()-begin,maxRssKiB:process.resourceUsage().maxRSS,...(g.teamCount===3?{scoreUnitDenominator:r.scoreUnitDenominator,hunterTotals:r.hunterTotals,runnerTotals:r.runnerTotals}:{})};
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [cmd,id,...extra]=process.argv.slice(2);
 if(extra.length)throw Error('unexpected arguments');
 if(cmd==='plan'&&!id)console.log(JSON.stringify({protocol,protocolHash,development:planGroups(),reserved:planGroups('reserved')}));
 else if(cmd==='run'&&id){const g=planGroups().find(x=>x.id===id);if(!g)throw Error('unknown development group; final locked');console.log(JSON.stringify({schema:'phase5-b-pilot-group-v1',protocolHash,group:g,rows:runGroup(g)}));}
 else throw Error('usage: phase5-b-pilot.mjs plan | run DEVELOPMENT_GROUP');
}
