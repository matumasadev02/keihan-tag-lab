import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {profiles,settingsFor} from './long-balance.mjs';
import {performance} from 'node:perf_hooks';
const seeds=Array.from({length:8},(_,i)=>100054+i);
const placements=['reference','original'];
export const controls=[
 {allocation:'fixed',rngOrder:'ABC',phaseOffset:0},
 {allocation:'cycle-forward',rngOrder:'ABC',phaseOffset:0},
 {allocation:'cycle-reverse',rngOrder:'ABC',phaseOffset:0},
 {allocation:'cycle-forward',rngOrder:'BCA',phaseOffset:0},
 {allocation:'cycle-forward',rngOrder:'CAB',phaseOffset:0},
 {allocation:'cycle-forward',rngOrder:'ABC',phaseOffset:120},
 {allocation:'cycle-forward',rngOrder:'ABC',phaseOffset:240}
];
export function planGroups(){
 const groups=[];
 for(const profile of placements)for(const seed of seeds){
   for(const teamCount of [2,3])for(const issue of [1,600])for(const window of [300,600]){
     groups.push({id:['mission',profile,seed,teamCount,issue,window].join('-'),kind:'mission',profile,seed,teamCount,issue,window,conditions:['fixed','expanded'].map(catalogueMode=>({catalogueMode}))});
   }
   groups.push({id:['fairness',profile,seed].join('-'),kind:'fairness',profile,seed,teamCount:3,issue:1,window:600,conditions:controls.map(c=>({...c}))});
 }
 return groups;
}
export function settingsForGroup(g,c){
 const s=settingsFor(profiles.find(p=>p.id===g.profile),'public-greedy',g.teamCount);
 // Hold publication schedule fixed even when the issue offset changes.
 s.regionConfig.publicationOffsets=[1,300,600,900,1200,1500];
 Object.assign(s.researchLoop,{issueOffset:g.issue,deadlineOffset:g.issue+g.window,noticeOffset:g.issue+g.window+60,
   aggregatePredictionContext:true,maxPredictionStates:20000,hunterMode:'belief',maxMetricNodes:50000,
   ...(g.kind==='mission'?{catalogueMode:c.catalogueMode,maxCatalogueNodes:50000}:{})});
 return s;
}
export function runGroup(g){
 const known=planGroups().find(x=>x.id===g.id);
 if(!known||JSON.stringify(known)!==JSON.stringify(g))throw Error('unplanned development group');
 return g.conditions.map(condition=>{
   const settings=settingsForGroup(g,condition),begin=performance.now();
   const r=createBoardMatch(settings)({teamCount:g.teamCount,seed:g.seed,encounter:'verified',
       ...(g.kind==='fairness'?{researchControls:condition}:{})}).result;
   const elapsedMs=performance.now()-begin,normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
   const innings=r.innings.map((i,j)=>{
     const b=r.boardInnings[j],trace=b.researchProposalTrace;
     const issued=i.main.filter(m=>m.start<i.terminal).length,achieved=i.main.filter(m=>m.result?.status==='achieved').length;
     if(achieved>issued)throw Error('achievement exceeds issuance');
     if(issued&&!trace?.proposal)throw Error('issued without verified proposal');
     if((b.runnerAvoidanceActions??[]).some(a=>!a.allowedIds.includes(a.actionId)))throw Error('illegal runner action');
     if(g.teamCount===3&&normal&&Object.values(i.allocation).reduce((a,v)=>a+BigInt(v),0n)!==BigInt(i.reason==='capture'?2*settings.Q*(settings.clock.T-i.L):0))throw Error('allocation conservation');
     return {inning:i.inning,runner:i.runner,hunters:i.hunters??[i.hunter],start:b.start,L:i.L,reason:i.reason,issued,achieved,
       proposalStatus:trace?.internalStatus??'not-reached',proposal:trace?.proposal??null,
       selectedScore:trace?.diagnostics?.scored?.find(x=>x.id===trace.proposal?.templateId)??null,
       catalogue:trace?.diagnostics?.catalogue??null,
       verification:trace?.diagnostics?{rootCount:trace.diagnostics.rootCount??null,totalNodes:trace.diagnostics.totalNodes??null,metricNodes:trace.diagnostics.metricNodes??null}:null,
       ...(g.teamCount===3?{allocation:i.allocation,hunterStations:b.hunterStations??Object.fromEntries(i.hunters.map((h,k)=>[h,settings.starts.hunters[k]]))}:{})};
   });
   if(normal&&(innings.length!==g.teamCount||new Set(innings.map(i=>i.runner)).size!==g.teamCount))throw Error('role count');
   if(normal&&g.kind==='fairness'&&condition.allocation!=='fixed'){
     for(const t of 'ABC'){
       const stations=innings.filter(i=>i.runner!==t).map(i=>i.hunterStations[t]).sort();
       if(JSON.stringify(stations)!==JSON.stringify([...settings.starts.hunters].sort()))throw Error('unbalanced hunter allocation');
     }
   }
   return {condition,normal,kind:r.kind,reason:r.reason,innings,elapsedMs,
     ...(g.teamCount===3?{scoreUnitDenominator:r.scoreUnitDenominator,runnerTotals:r.runnerTotals,hunterTotals:r.hunterTotals}:{})};
 });
}
const sum=(xs,f)=>xs.reduce((a,x)=>a+f(x),0);
function metrics(row,n){
 if(!row.normal)return null;
 const r={survival:sum(row.innings,i=>i.L)/(1800*n),captures:sum(row.innings,i=>+(i.reason==='capture'))/n,
   issued:sum(row.innings,i=>i.issued)/n,achieved:sum(row.innings,i=>i.achieved)/n,elapsedMs:row.elapsedMs};
 if(n===3)for(const team of 'ABC'){
   r['hunter'+team]=Number(row.hunterTotals[team])/row.scoreUnitDenominator;
   r['runner'+team]=Number(row.runnerTotals[team])/row.scoreUnitDenominator;
 }
 return r;
}
export function summarize(records){
 const plan=planGroups(),by=new Map(records.map(r=>[r.group.id,r]));
 if(by.size!==records.length||records.some(r=>JSON.stringify(plan.find(g=>g.id===r.group.id))!==JSON.stringify(r.group)))throw Error('unexpected group');
 const comparisons=[];
 for(const g of plan){
   const record=by.get(g.id);
   for(let j=1;j<g.conditions.length;j++){
     // Mission: fixed vs expanded. Fairness: fixed vs two balanced orientations;
     // movement stream and clock phase compared against cycle-forward, ABC, 0.
     const control=g.kind==='mission'||j<3?0:1;
     const a=record&&metrics(record.rows[control],g.teamCount),b=record&&metrics(record.rows[j],g.teamCount);
     comparisons.push({group:g.id,kind:g.kind,profile:g.profile,seed:g.seed,teamCount:g.teamCount,issue:g.issue,window:g.window,
       control:g.conditions[control],treatment:g.conditions[j],normal:!!(a&&b),
       controlMetrics:a??null,treatmentMetrics:b??null,delta:a&&b?Object.fromEntries(Object.keys(a).map(k=>[k,b[k]-a[k]])):null});
   }
 }
 return {expectedGroups:plan.length,receivedGroups:records.length,expectedMatches:sum(plan,g=>g.conditions.length),
   receivedMatches:sum(records,r=>r.rows.length),comparisons,adoption:'development-only-final-locked'};
}
