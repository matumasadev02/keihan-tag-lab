import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {profiles,settingsFor} from './long-balance.mjs';
import {buildLateCatalogue} from '../phase5-missions/late-catalogue.mjs';
import {convertRegionHistory} from '../phase5-missions/public-region-history.mjs';
import {proposeVerifiedVisit} from '../phase5-missions/verified-m2-pipeline.mjs';
import {performance} from 'node:perf_hooks';

export const orders=['ABC','ACB','BAC','BCA','CAB','CBA'];
export const seeds=Array.from({length:8},(_,i)=>100054+i);
export function planGroups(){
 const groups=[];
 for(const profile of profiles)for(const seed of seeds){
   groups.push({id:'natural-'+profile.id+'-'+seed,profile:profile.id,seed,order:null,kind:'natural',
     conditions:['baseline','belief'].flatMap(hunterMode=>[false,true].map(swap=>({hunterMode,swap})))});
   if(['reference','original'].includes(profile.id)){
     // Full permutation crossing, not assigning one permutation per seed.
     for(const order of orders)groups.push({id:'order-'+profile.id+'-'+seed+'-'+order,profile:profile.id,seed,order,kind:'order',
       conditions:[false,true].map(swap=>({hunterMode:'belief',swap}))});
   }
 }
 return groups;
}
function missionChecks(settings,r,seed){
 const rows=[],cfg=settings.researchLoop,board=settings.board;
 for(const i of r.boardInnings)for(const offset of [1,600]){
   const at=i.start+offset;
   // The reference and original profiles share this fixed publication schedule.
   const reached=i.events.at(-1).at>at;
   for(const window of [300,600]){
     if(!reached){for(const catalogue of ['fixed','expanded'])for(const difficulty of [300,700])rows.push({inning:i.inning,offset,window,catalogue,difficulty,status:'not-reached'});continue;}
     const frames=i.regionNotices.filter(f=>f.slot<=at).map(frame=>({inningId:i.inning,frame}));
     const common={board,at,start:i.start,cap:i.start+settings.clock.T,deadline:at+window,initialStations:cfg.initialStations,waitSeconds:settings.clock.waitSeconds,maxStations:59};
     const history=convertRegionHistory({inningId:i.inning,runner:i.runner,at,start:i.start,absolute:true,stations:board.input.stations,regions:settings.regionConfig.regions,frames,maxStations:59});
     const expanded=buildLateCatalogue({...common,history,maxMetricNodes:50000});
     for(const catalogue of ['fixed','expanded'])for(const difficulty of [300,700]){
       if(catalogue==='expanded'&&expanded.kind!=='complete'){
         rows.push({inning:i.inning,offset,window,catalogue,difficulty,status:expanded.kind});continue;
       }
       const templates=catalogue==='fixed'?cfg.templates:expanded.templates;
       const x=proposeVerifiedVisit({...common,slot:0,seed,method:'M2a',weights:cfg.weights,targetDifficulty:difficulty,inningId:i.inning,runner:i.runner,
         regions:settings.regionConfig.regions,frames,pois:[],templates,strictInterior:true,eventMode:true,longVisitMode:true,optimize:true,includeDiagnostics:true,
         maxMetricNodes:50000,maxTotalNodes:10000,maxTotalSets:10000});
       const proposal=x.publicOutput.proposal,scored=x.diagnostics?.scored??[];
       rows.push({inning:i.inning,offset,window,catalogue,difficulty,status:x.internalStatus,rootCount:x.diagnostics?.rootCount??expanded.rootCount,
         candidateCount:templates.length,verifiedCount:scored.length,selected:proposal,selectedScore:scored.find(s=>s.id===proposal?.templateId)??null,
         necessaryCandidates:catalogue==='expanded'?expanded.necessaryCandidates:null,metricNodes:x.diagnostics?.metricNodes??null,totalNodes:x.diagnostics?.totalNodes??null});
     }
   }
 }
 return rows;
}
export function runGroup(g){
 const canonical=planGroups().find(x=>x.id===g.id);
 if(!canonical||JSON.stringify(g)!==JSON.stringify(canonical))throw new TypeError('unplanned development group');
 const profile=profiles.find(x=>x.id===g.profile);
 return g.conditions.map(c=>{
   const settings=settingsFor(profile,'public-greedy',3);
   if(c.swap)settings.starts={...settings.starts,hunters:[...settings.starts.hunters].reverse()};
   Object.assign(settings.researchLoop,{hunterMode:c.hunterMode,aggregatePredictionContext:true,maxPredictionStates:20000});
   const begin=performance.now();
   const r=createBoardMatch(settings)({teamCount:3,seed:g.seed,encounter:'verified',...(g.order?{researchRunnerOrder:[...g.order]}:{})}).result;
   const elapsedMs=performance.now()-begin,normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
   const innings=r.innings.map((i,j)=>({inning:i.inning,runner:i.runner,hunters:i.hunters,start:r.boardInnings[j].start,L:i.L,reason:i.reason,
      allocation:i.allocation,issued:i.main.filter(m=>m.start<i.terminal).length,achieved:i.main.filter(m=>m.result?.status==='achieved').length,
      hunterStations:Object.fromEntries(i.hunters.map((t,h)=>[t,settings.starts.hunters[h]])),proposalStatus:r.boardInnings[j].researchProposalTrace?.internalStatus??'not-reached'}));
   if(normal&&(innings.length!==3||new Set(innings.map(i=>i.runner)).size!==3||g.order&&innings.map(i=>i.runner).join('')!==g.order))throw Error('rotation mismatch');
   if(normal)for(const i of innings){
      const allocated=Object.values(i.allocation).reduce((s,x)=>s+BigInt(x),0n);
      if(allocated!==BigInt(i.reason==='capture'?2*settings.Q*(settings.clock.T-i.L):0))throw Error('allocation conservation');
   }
   const mission=g.kind==='natural'&&!c.swap&&c.hunterMode==='belief'&&['reference','original'].includes(g.profile)&&normal?missionChecks(settings,r,g.seed):[];
   const hunterReasons={};for(const i of r.boardInnings)for(const a of i.researchActions??[])hunterReasons[a.reason]=(hunterReasons[a.reason]??0)+1;
   return {condition:c,normal,kind:r.kind,reason:r.reason,innings,elapsedMs,scoreUnitDenominator:r.scoreUnitDenominator,
     runnerTotals:r.runnerTotals,hunterTotals:r.hunterTotals,hunterReasons,mission};
 });
}
const sum=(xs,fn)=>xs.reduce((n,x)=>n+fn(x),0);
const mean=xs=>xs.length?sum(xs,x=>x)/xs.length:null;
function matchMetrics(r){
 if(!r.normal)return null;
 const hunter=Object.fromEntries(Object.entries(r.hunterTotals).map(([t,v])=>[t,Number(v)/r.scoreUnitDenominator]));
 return {survival:sum(r.innings,i=>i.L)/5400,captures:sum(r.innings,i=>Number(i.reason==='capture'))/3,
    issued:sum(r.innings,i=>i.issued)/3,achieved:sum(r.innings,i=>i.achieved)/3,elapsedMs:r.elapsedMs,
    hunterGap:Math.max(...Object.values(hunter))-Math.min(...Object.values(hunter)),...Object.fromEntries(Object.entries(hunter).map(([t,v])=>['hunter'+t,v]))};
}
export function summarize(records){
 const plan=planGroups(),index=new Map(records.map(r=>[r.group.id,r]));
 if(index.size!==records.length||records.some(r=>JSON.stringify(plan.find(g=>g.id===r.group.id))!==JSON.stringify(r.group)))throw Error('group keys');
 const pairs=[];
 for(const g of plan.filter(g=>g.kind==='natural')){
   const r=index.get(g.id);
   for(const [factor,control,treatment] of [
      ['swap-belief',{hunterMode:'belief',swap:false},{hunterMode:'belief',swap:true}],
      ['hunter-original',{hunterMode:'baseline',swap:false},{hunterMode:'belief',swap:false}],
      ['hunter-swapped',{hunterMode:'baseline',swap:true},{hunterMode:'belief',swap:true}]
   ]){
      const a=r?.rows.find(x=>JSON.stringify(x.condition)===JSON.stringify(control)),b=r?.rows.find(x=>JSON.stringify(x.condition)===JSON.stringify(treatment));
      const x=a&&matchMetrics(a),y=b&&matchMetrics(b);
      pairs.push({factor,profile:g.profile,seed:g.seed,normal:!!(x&&y),delta:x&&y?Object.fromEntries(Object.keys(x).map(k=>[k,y[k]-x[k]])):null});
   }
 }
 const paired=['swap-belief','hunter-original','hunter-swapped'].flatMap(factor=>profiles.map(p=>{
    const all=pairs.filter(x=>x.factor===factor&&x.profile===p.id),ok=all.filter(x=>x.normal);
    return {factor,profile:p.id,expected:all.length,complete:ok.length,mean:ok.length?Object.fromEntries(Object.keys(ok[0].delta).map(k=>[k,mean(ok.map(x=>x.delta[k]))])):null};
 }));
 const balanced=[];
 for(const profile of ['reference','original'])for(const seed of seeds){
   const gs=plan.filter(g=>g.kind==='order'&&g.profile===profile&&g.seed===seed);
   const rs=gs.flatMap(g=>index.get(g.id)?.rows??[]);
   const complete=rs.length===12&&rs.every(r=>r.normal);
   const teams=complete?Object.fromEntries([... 'ABC'].map(t=>[t,{
     runner:mean(rs.map(r=>Number(r.runnerTotals[t])/r.scoreUnitDenominator)),
     hunter:mean(rs.map(r=>Number(r.hunterTotals[t])/r.scoreUnitDenominator)),
     slot0:sum(rs,r=>sum(r.innings,i=>Number(i.hunters[r.condition.swap?1:0]===t))),
     slot1:sum(rs,r=>sum(r.innings,i=>Number(i.hunters[r.condition.swap?0:1]===t))),
     runnerPositions:[0,1,2].map(j=>sum(rs,r=>Number(r.innings[j].runner===t)))
   }])):null;
   balanced.push({profile,seed,received:rs.length,complete,teams});
 }
 const checks=records.flatMap(r=>r.rows.flatMap(x=>x.mission??[]));
 const mission=[];
 for(const offset of [1,600])for(const window of [300,600])for(const catalogue of ['fixed','expanded'])for(const difficulty of [300,700]){
   const xs=checks.filter(x=>x.offset===offset&&x.window===window&&x.catalogue===catalogue&&x.difficulty===difficulty);
   const status={};for(const x of xs)status[x.status]=(status[x.status]??0)+1;
   mission.push({offset,window,catalogue,difficulty,expected:48,received:xs.length,status,selectedScores:xs.filter(x=>x.selectedScore).map(x=>x.selectedScore)});
 }
 return {expectedGroups:plan.length,receivedGroups:records.length,expectedMatches:sum(plan,g=>g.conditions.length),receivedMatches:sum(records,r=>r.rows.length),paired,balanced,mission,adoption:'development-only-final-locked'};
}
