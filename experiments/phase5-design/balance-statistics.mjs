import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {protocol,protocolHash,buildGroups,collect} from './balance-batch.mjs';
const metrics=['survival','achieved','captures','issued'];
const comparisons=[['lookahead','public-control'],['public-control','public-greedy'],['public-greedy','avoidance'],['lookahead','avoidance']];
const avg=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const ratio=(n,d)=>d?n/d:null;
const key=(p,t,s,m)=>JSON.stringify([p,t,s,m]);
const normalize=(r,k)=>r.metrics[k].value/(r.teamCount*(k==='survival'?1800:1));
const distribution=xs=>({n:xs.length,mean:avg(xs),min:xs.length?Math.min(...xs):null,max:xs.length?Math.max(...xs):null});
function fraction(s){
 if(typeof s!=='string'||!/^\d+\/\d+$/.test(s))return null;
 const [n,d]=s.split('/').map(Number);return d>0&&Number.isFinite(n/d)?n/d:null;
}
function scoreDistributions(rs,teamCount){
 const teams=['A','B','C'].slice(0,teamCount);
 return {auditMatches:rs.filter(r=>Array.isArray(r.roleAudit)).length,teams:teams.map(team=>{
   const runner=[],hunter=[],mission=[],runnerPoints=[],hunterPoints=[];
   for(const r of rs){
     for(const i of r.roleAudit??[]){
       if(i.runner===team){const x=fraction(i.score?.runner);if(x!==null)runner.push(x);mission.push(i.achieved);}
       else if(i.hunters.includes(team)){const x=fraction(i.score?.hunter);if(x!==null)hunter.push(x);}
     }
     const t=r.teamTotals;
     if(t&&Number.isFinite(t.denominator)&&t.denominator>0){
       const a=Number(t.runner?.[team])/t.denominator,b=Number(t.hunter?.[team])/t.denominator;
       if(Number.isFinite(a)&&Number.isFinite(b)){runnerPoints.push(a);hunterPoints.push(b);}
     }
   }
   return {team,runnerBaseRatio:distribution(runner),hunterBaseRatio:distribution(hunter),runnerMissionCount:distribution(mission),
     threeTeamRunnerPoints:distribution(runnerPoints),threeTeamHunterAllocatedPoints:distribution(hunterPoints)};
 })};
}
function interval(values){
 const sorted=[...values].sort((a,b)=>a-b),q=p=>{const i=(sorted.length-1)*p,j=Math.floor(i);return sorted[j]+(sorted[Math.min(j+1,sorted.length-1)]-sorted[j])*(i-j);};
 return [q(.025),q(.975)];
}
function bootstrap(clusters,draws,seed){
 if(clusters.length<2)return null;
 let rng=seed>>>0;const next=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
 const samples=Array.from({length:draws},()=>avg(Array.from({length:clusters.length},()=>clusters[Math.floor(next()*clusters.length)])));
 return interval(samples);
}
// Uses the reserved DEVELOPMENT protocol only. An incomplete/failed pair is
// never imputed. Pooled inference uses complete seed blocks across all strata.
export function analyzeDevelopment(report,{draws=10000,bootstrapSeed=80391}={}){
 if(report.schema!=='phase5-balance-collection-v1'||report.origin?.protocolHash!==protocolHash||!Array.isArray(report.rows)||!Number.isSafeInteger(draws)||draws<100||draws>100000||!Number.isSafeInteger(bootstrapSeed))throw new TypeError('development collection');
 const expected=buildGroups(),seeds=[...new Set(expected.map(g=>g.seed))],strata=protocol.profiles.flatMap(p=>protocol.teams.map(t=>({profile:p.id,teamCount:t})));
 const allowed=new Set(expected.flatMap(g=>g.modes.map(m=>key(g.profile.id,g.teamCount,g.seed,m)))),rows=new Map();
 for(const r of report.rows){
   const k=key(r.profile,r.teamCount,r.seed,r.mode),den=r.teamCount;
   if(!allowed.has(k)||rows.has(k)||r.encounter!==protocol.encounter||!metrics.every(m=>{const x=r.metrics?.[m];return x&&x.key===JSON.stringify([r.profile,r.teamCount,r.seed,r.encounter])&&['normal','pending','exception','failed'].includes(x.state)&&(x.state==='normal'?Number.isFinite(x.value)&&x.value>=0&&x.value<=(m==='survival'?den*1800:den):x.value===null);})||new Set(metrics.map(m=>r.metrics[m].state)).size!==1)throw new TypeError('invalid trial');
   if(r.metrics.issued.state==='normal'&&(r.metrics.achieved.value>r.metrics.issued.value||['issued','achieved','captures'].some(m=>!Number.isSafeInteger(r.metrics[m].value))))throw new TypeError('invalid count');
   rows.set(k,r);
 }
 if(report.expected!==expected.length||report.complete*protocol.modes.length!==rows.size||!Array.isArray(report.missing)||report.complete+report.missing.length!==expected.length)throw new TypeError('collection completeness');
 const normal=r=>r?.metrics.survival.state==='normal';
 const paired=[],summaries=[];
 for(const s of strata){
   for(const mode of protocol.modes){
     const rs=seeds.map(seed=>rows.get(key(s.profile,s.teamCount,seed,mode))).filter(Boolean),ok=rs.filter(normal);
     const totals=Object.fromEntries(metrics.map(m=>[m,ok.reduce((n,r)=>n+r.metrics[m].value,0)]));
     const reasons={},failures={};
     for(const r of rs){for(const [k,v] of Object.entries(r.reasons??{}))reasons[k]=(reasons[k]??0)+v;for(const [k,v] of Object.entries(r.failures??{}))failures[k]=(failures[k]??0)+v;}
     // One decision may query multiple hunters. A budget failure terminates
     // at the first unavailable prediction, as recorded by #490.
     const needed=(reasons['public-hunter-avoidance']??0)+(reasons['prediction-unavailable']??0);
     summaries.push({...s,mode,expected:seeds.length,received:rs.length,normal:ok.length,totals,
       survivalShare:ratio(totals.survival,ok.length*s.teamCount*1800),achievementShare:ratio(totals.achieved,ok.length*s.teamCount),
       captureShare:ratio(totals.captures,ok.length*s.teamCount),issuanceShare:ratio(totals.issued,ok.length*s.teamCount),
       achievedAfterIssue:ratio(totals.achieved,totals.issued),reasons,failures,budgetFailureShare:ratio(failures['budget-exhausted']??0,needed),
       elapsedMs:avg(rs.map(r=>r.measurements?.elapsedMs).filter(Number.isFinite)),roleScoreDistributions:scoreDistributions(ok,s.teamCount)});
   }
   for(const [control,treatment] of comparisons){
     const deltas=[],statusCounts={};
     for(const seed of seeds){
       const a=rows.get(key(s.profile,s.teamCount,seed,control)),b=rows.get(key(s.profile,s.teamCount,seed,treatment));
       const status=(a?.metrics.survival.state??'missing')+'/'+(b?.metrics.survival.state??'missing');
       statusCounts[status]=(statusCounts[status]??0)+1;
       if(normal(a)&&normal(b))deltas.push({seed,values:Object.fromEntries(metrics.map(m=>[m,normalize(b,m)-normalize(a,m)]))});
     }
     const rate=deltas.length/seeds.length;
     paired.push({...s,control,treatment,expected:seeds.length,complete:deltas.length,rate,statusCounts,deltas,
       metrics:Object.fromEntries(metrics.map(m=>{const vs=deltas.map(d=>d.values[m]);return [m,{mean:avg(vs),ci95:rate>=.95?bootstrap(vs,draws,bootstrapSeed):null}];}))});
   }
 }
 const pooled=comparisons.map(([control,treatment])=>{
   const ps=paired.filter(p=>p.control===control&&p.treatment===treatment);
   const blocks=seeds.map(seed=>ps.map(p=>p.deltas.find(d=>d.seed===seed))).filter(b=>b.every(Boolean));
   const eligible=report.complete===expected.length&&ps.every(p=>p.rate>=.95)&&blocks.length/seeds.length>=.95;
   return {control,treatment,completeSeedBlocks:blocks.length,expectedSeedBlocks:seeds.length,eligible,
     metrics:Object.fromEntries(metrics.map(m=>{const vs=blocks.map(b=>avg(b.map(d=>d.values[m])));return [m,{mean:avg(vs),ci95:eligible?bootstrap(vs,draws,bootstrapSeed):null}];}))};
 });
 const primary=pooled.find(p=>p.control==='public-greedy'&&p.treatment==='avoidance');
 const s=primary.metrics.survival.ci95,a=primary.metrics.achieved.ci95;
 return {schema:'phase5-development-statistics-v1',origin:report.origin,expectedGroups:expected.length,completeGroups:report.complete,draws,bootstrapSeed,
   summaries,paired,pooled,provisionalStatisticalGate:!primary.eligible?'insufficient-data':s&&a&&s[0]>0&&a[0]>=-.05?'statistical-threshold-met':'statistical-threshold-not-met',adoption:'not-authorized-development-only'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [mode,path]=process.argv.slice(2);
 if(!path||!['collection','directory'].includes(mode))throw new Error('usage: balance-statistics.mjs collection FILE | directory DIR');
 const report=mode==='directory'?collect({out:path}):JSON.parse(readFileSync(path,'utf8'));
 console.log(JSON.stringify(analyzeDevelopment(report),null,2));
}
