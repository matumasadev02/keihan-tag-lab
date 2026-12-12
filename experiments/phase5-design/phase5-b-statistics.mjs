// Exploratory B-pilot statistics. No final seeds, adoption decision or lock change.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {plan,check,checkOrigin,metricsFromRow,collectionSchema} from './phase5-b-batch.mjs';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const avg=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const metrics=['issued','achieved','survival','hunterPoints','captures'];
const seeds=[...new Set(plan.map(g=>g.seed))];
const specs=[
 ['issued','catalogue'],['achieved','catalogue'],['survival','hunter'],['hunterPoints','hunter']
];
const difference=(m,k,f)=>f==='catalogue'?((m[2][k]-m[0][k])+(m[3][k]-m[1][k]))/2:((m[1][k]-m[0][k])+(m[3][k]-m[2][k]))/2;
const interaction=(m,k)=>(m[3][k]-m[2][k])-(m[1][k]-m[0][k]);
const conditionKeys=['fixed-P02','fixed-Belief','expanded-P02','expanded-Belief'];
function bootstrap(vectors,draws=20000){
 if(vectors.length<2)return null;
 let rng=80391;
 const next=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
 const columns=vectors[0].map(()=>[]);
 for(let d=0;d<draws;d++){
   const sums=columns.map(()=>0);
   for(let i=0;i<vectors.length;i++){const v=vectors[Math.floor(next()*vectors.length)];v.forEach((x,k)=>sums[k]+=x);}
   sums.forEach((s,k)=>columns[k].push(s/vectors.length));
 }
 return columns.map(xs=>{
   xs.sort((a,b)=>a-b);
   const q=p=>{const i=(xs.length-1)*p,j=Math.floor(i);return xs[j]+(xs[Math.min(j+1,xs.length-1)]-xs[j])*(i-j);};
   return {ci95:[q(.025),q(.975)],ci9875:[q(.00625),q(.99375)]};
 });
}
function validate(report){
 checkOrigin(report?.origin);
 if(report.schema!==collectionSchema||report.finalLocked!==true||report.expectedGroups!==64||report.expectedMatches!==256||!Array.isArray(report.records)||!Array.isArray(report.missing)||!report.fileHashes)throw Error('collection schema');
 const by=new Map();
 for(const record of report.records){
   const g=plan.find(x=>x.id===record.group?.id);
   if(!g||by.has(g.id))throw Error('unknown/duplicate group');
   check(record,g,report.origin);
   const sha=createHash('sha256').update(JSON.stringify(record)+'\n').digest('hex');
   if(report.fileHashes[g.id]!==sha)throw Error('record hash mismatch');
   by.set(g.id,record);
 }
 if(!same(report.missing,plan.filter(g=>!by.has(g.id)).map(g=>g.id))||!same(Object.keys(report.fileHashes).sort(),[...by.keys()].sort()))throw Error('missing/hash index mismatch');
 return by;
}
export function analyze(report){
 const by=validate(report),rows=plan.map(g=>{
   const record=by.get(g.id);
   const m=record?.rows.map(r=>metricsFromRow(r,g));
   return {group:g,record,normal:!!m&&m.every(x=>x!==null),metrics:m??null};
 });
 const subsets=(key,select)=>[...new Set(rows.map(key))].map(k=>({key:k,...select(rows.filter(r=>key(r)===k))}));
 const describe=rs=>{
   const normal=rs.filter(r=>r.normal);
   const conditions=conditionKeys.map((condition,i)=>{
     const received=rs.filter(r=>r.record),ok=received.filter(r=>r.metrics[i]!==null);
     const captures=ok.reduce((s,r)=>s+r.record.rows[i].innings.filter(j=>j.reason==='capture').length,0);
     return {condition,expected:rs.length,received:received.length,normal:ok.length,captures,
       captureSeeds:new Set(ok.filter(r=>r.metrics[i].captures>0).map(r=>r.group.seed)).size,
       means:Object.fromEntries(metrics.map(k=>[k,avg(ok.map(r=>r.metrics[i][k]))])),
       elapsedMs:avg(received.map(r=>r.record.rows[i].elapsedMs))};
   });
   const paired=[[0,2],[1,3],[0,1],[2,3]].map(([a,b])=>{
     const ok=rs.filter(r=>r.metrics?.[a]&&r.metrics?.[b]);
     return {control:conditionKeys[a],treatment:conditionKeys[b],expected:rs.length,normal:ok.length,rate:ok.length/rs.length};
   });
   return {expected:rs.length,received:rs.filter(r=>r.record).length,completeNormal:normal.length,rate:normal.length/rs.length,conditions,paired,
     effects:specs.map(([metric,factor])=>({metric,factor,mean:avg(normal.map(r=>difference(r.metrics,metric,factor)))})),
     interactions:Object.fromEntries(metrics.map(k=>[k,avg(normal.map(r=>interaction(r.metrics,k)))]))};
 };
 const strata=subsets(r=>r.group.profile+'/'+r.group.teamCount,describe);
 const controls=subsets(r=>r.group.profile+'/'+r.group.teamCount+'/'+r.group.controls.phaseOffset+'/'+r.group.controls.rngOrder,describe);
 const teams=subsets(r=>String(r.group.teamCount),describe);
 const blocks=seeds.map(seed=>rows.filter(r=>r.group.seed===seed)).filter(rs=>rs.length===8&&rs.every(r=>r.normal));
 const vectors=blocks.map(rs=>specs.map(([k,f])=>avg(rs.map(r=>difference(r.metrics,k,f)))));
 const eligible=by.size===64&&blocks.length/seeds.length>=.95&&strata.every(s=>s.rate>=.95&&s.paired.every(p=>p.rate>=.95))&&controls.every(s=>s.rate>=.95);
 const intervals=eligible?bootstrap(vectors):null;
 const pooled=specs.map(([metric,factor],i)=>{
   const values=vectors.map(v=>v[i]),mean=avg(values),sd=values.length>1?Math.sqrt(values.reduce((s,x)=>s+(x-mean)**2,0)/(values.length-1)):null;
   return {metric,factor,mean,seedSd:sd,ci95:intervals?.[i].ci95??null,ci9875:intervals?.[i].ci9875??null,
     // Approximation only; 8 development seeds do not establish power.
     projectedSe128:sd===null?null:sd/Math.sqrt(128)};
 });
 const captureTotal=rows.reduce((n,r)=>n+(r.record?.rows??[]).filter(x=>x.normal).reduce((s,x)=>s+x.innings.filter(i=>i.reason==='capture').length,0),0);
 const captureSeeds=new Set(rows.filter(r=>r.metrics?.some(m=>m&&m.captures>0)).map(r=>r.group.seed)).size;
 return {schema:'phase5-b-pilot-statistics-v1',origin:report.origin,finalLocked:true,expectedGroups:64,receivedGroups:by.size,
   expectedSeedBlocks:8,completeSeedBlocks:blocks.length,eligibleForExploratoryIntervals:eligible,bootstrap:{draws:20000,seed:80391,unit:'complete seed block',method:'linear percentile',family:4},
   strata,controls,teams,pooled,interactions:Object.fromEntries(metrics.map(k=>[k,avg(blocks.map(rs=>avg(rs.map(r=>interaction(r.metrics,k)))))])),
   captureTotal,captureSeeds,missing:report.missing,abnormalGroups:rows.filter(r=>r.record&&!r.normal).map(r=>r.group.id),
   caveats:['development-only; intervals not confirmatory','some phase/RNG strata have no development assignment','capture rarity and score-scale comparability must be reviewed','no proof of legal action or safety from summary alone'],
   adoption:'not-authorized-development-only'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [file,...extra]=process.argv.slice(2);if(!file||extra.length)throw Error('usage: phase5-b-statistics.mjs COLLECTION');
 console.log(JSON.stringify(analyze(JSON.parse(readFileSync(file,'utf8')))));
}
