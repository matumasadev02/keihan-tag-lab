// Full-size storage preflight ONLY. No actual engine execution path.
// Reserved group metadata is enumerated; every row is synthetic, and no
// result can be consumed as actual final evidence. Keep pilot guards intact.
import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync,existsSync,readFileSync,readdirSync,openSync,writeFileSync,fsyncSync,closeSync,renameSync,unlinkSync,rmdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {planGroups,protocolHash} from './phase5-b-pilot.mjs';
import {metricsFromRow} from './phase5-b-batch.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const plan=planGroups('reserved'),byId=new Map(plan.map(g=>[g.id,g]));
export const schema='phase5-b-final-SYNTHETIC-preflight-v1';
export function lockedPlan(){
 const counts={};
 for(const g of plan){
   const k=[g.profile,g.teamCount,g.controls.phaseOffset,g.controls.rngOrder].join('/');
   counts[k]=(counts[k]??0)+1;
 }
 return {schema,finalLocked:true,synthetic:true,authorization:false,protocolHash,groups:structuredClone(plan),
   expectedGroups:plan.length,expectedMatches:plan.length*4,
   expectedInnings:plan.reduce((n,g)=>n+g.teamCount*4,0),counts};
}
const canonical=g=>{
 if(!byId.has(g?.id)||!same(byId.get(g.id),g))throw Error('unplanned synthetic group');
 return byId.get(g.id);
};
export function fixtureRecord(g){
 g=canonical(g);
 // Deliberately obvious artificial values; not a simulation and not
 // derived from reserved seeds. Reuse existing metric consistency check.
 const teams=['A','B','C'].slice(0,g.teamCount);
 const rows=g.conditions.map((condition,k)=>{
   const innings=teams.map((runner,j)=>{
     const hunters=teams.filter(t=>t!==runner),L=k%2?1740:1800,issued=+(k>=2);
     return {inning:'i'+(j+1),runner,hunters,T:1800,L,reason:L===1800?'cap':'capture',issued,achieved:issued,
       proposalStatus:issued?'proposed':'no-verified-candidate',
       ...(g.teamCount===2?{score:{hunter:(1800-L)+'/1800'}}:
         {allocation:Object.fromEntries(teams.map(t=>[t,String(t===hunters[0]?32*(1800-L):0)]))})};
   });
   const row={condition,normal:true,kind:'normal',reason:'synthetic-only',innings,elapsedMs:0,maxRssKiB:0,
     ...(g.teamCount===3?{scoreUnitDenominator:3600,hunterTotals:Object.fromEntries(teams.map(t=>[t,
       String(innings.reduce((n,i)=>n+Number(i.allocation[t]),0))]))}:{})};
   return {...row,metrics:metricsFromRow(row,g)};
 });
 return {schema,synthetic:true,finalLocked:true,authorization:false,protocolHash,group:structuredClone(g),rows};
}
export function validateFixture(record,g){
 const expected=fixtureRecord(g);
 if(!same(record,expected))throw Error('synthetic record mismatch');
 return record;
}
const filename=(out,g)=>join(out,'SYNTHETIC-'+g.id+'.json');
const marker={schema,synthetic:true,finalLocked:true,protocolHash};
function prepare(out){
 mkdirSync(out,{recursive:true});
 const path=join(out,'SYNTHETIC-ONLY.marker');
 if(!existsSync(path)){
   if(readdirSync(out).length)throw Error('refuse nonempty nonfixture directory');
   writeFileSync(path,JSON.stringify(marker)+'\n',{flag:'wx'});
 }
 if(!same(JSON.parse(readFileSync(path,'utf8')),marker))throw Error('fixture directory mismatch');
}
function load(out,g){
 const bytes=readFileSync(filename(out,g));
 const record=validateFixture(JSON.parse(bytes),g);
 if(!bytes.equals(Buffer.from(JSON.stringify(record)+'\n')))throw Error('noncanonical fixture bytes');
 return {record,sha256:sha(bytes),bytes:bytes.length};
}
export function saveFixture(out,id){
 const g=byId.get(id);if(!g)throw Error('unknown synthetic group');
 prepare(out);const file=filename(out,g);
 if(existsSync(file))return load(out,g);
 const lock=file+'.lock';mkdirSync(lock);let tmp=null;
 try{
   if(existsSync(file))return load(out,g);
   const bytes=Buffer.from(JSON.stringify(fixtureRecord(g))+'\n');
   tmp=file+'.'+randomUUID()+'.tmp';
   const fd=openSync(tmp,'wx');
   try{writeFileSync(fd,bytes);fsyncSync(fd);}finally{closeSync(fd);}
   if(existsSync(file))throw Error('unexpected concurrent result');
   renameSync(tmp,file);tmp=null;
   const restored=load(out,g);if(restored.sha256!==sha(bytes))throw Error('fixture readback mismatch');
   return restored;
 }finally{if(tmp!==null&&existsSync(tmp))unlinkSync(tmp);rmdirSync(lock);}
}
export function collectFixtures(out){
 prepare(out);
 const allowed=new Set(['SYNTHETIC-ONLY.marker',...plan.map(g=>'SYNTHETIC-'+g.id+'.json')]);
 for(const name of readdirSync(out))if(!allowed.has(name))throw Error('unexpected or unfinished fixture file '+name);
 const entries=plan.filter(g=>existsSync(filename(out,g))).map(g=>load(out,g));
 const present=new Set(entries.map(e=>e.record.group.id));
 return {schema,synthetic:true,finalLocked:true,authorization:false,protocolHash,
   expectedGroups:plan.length,expectedMatches:plan.length*4,missing:plan.filter(g=>!present.has(g.id)).map(g=>g.id),
   records:entries.map(e=>e.record),manifest:Object.fromEntries(entries.map(e=>[e.record.group.id,{sha256:e.sha256,bytes:e.bytes}]))};
}
const avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
function intervals(vectors){
 let rng=80391;
 const next=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
 const cols=Array.from({length:4},()=>[]);
 for(let d=0;d<20000;d++){
   const sums=[0,0,0,0];
   for(let i=0;i<vectors.length;i++){const v=vectors[Math.floor(next()*vectors.length)];v.forEach((x,k)=>sums[k]+=x);}
   sums.forEach((s,k)=>cols[k].push(s/vectors.length));
 }
 return cols.map(xs=>{
   xs.sort((a,b)=>a-b);
   const q=p=>{const i=(xs.length-1)*p,j=Math.floor(i);return xs[j]+(xs[Math.min(j+1,xs.length-1)]-xs[j])*(i-j);};
   return {ci95:[q(.025),q(.975)],ci9875:[q(.00625),q(.99375)]};
 });
}
export function analyzeFixtures(report){
 if(report?.schema!==schema||report.synthetic!==true||report.authorization!==false||report.finalLocked!==true||
    report.protocolHash!==protocolHash||report.expectedGroups!==1024||report.expectedMatches!==4096||
    !Array.isArray(report.records)||!Array.isArray(report.missing)||!report.manifest)throw Error('fixture collection schema');
 const seen=new Map();
 for(const r of report.records){
   const g=byId.get(r.group?.id);if(!g||seen.has(g.id))throw Error('duplicate/unknown fixture');
   validateFixture(r,g);const bytes=Buffer.from(JSON.stringify(r)+'\n');
   if(!same(report.manifest[g.id],{sha256:sha(bytes),bytes:bytes.length}))throw Error('fixture manifest mismatch');
   seen.set(g.id,r);
 }
 if(!same(report.missing,plan.filter(g=>!seen.has(g.id)).map(g=>g.id))||
    !same(Object.keys(report.manifest).sort(),[...seen.keys()].sort()))throw Error('fixture index mismatch');
 const blocks=[];
 for(let seed=200000;seed<200128;seed++){
   const rs=plan.filter(g=>g.seed===seed).map(g=>seen.get(g.id));
   if(rs.length!==8||rs.some(r=>!r))continue;
   const diffs=rs.map(r=>{
     const m=r.rows.map(row=>metricsFromRow(row,r.group));
     return ['issued','achieved','survival','hunterPoints'].map((k,j)=>j<2?
       ((m[2][k]-m[0][k])+(m[3][k]-m[1][k]))/2:
       ((m[1][k]-m[0][k])+(m[3][k]-m[2][k]))/2);
   });
   blocks.push([0,1,2,3].map(k=>avg(diffs.map(v=>v[k]))));
 }
 const complete=seen.size===1024&&blocks.length===128;
 const ci=complete?intervals(blocks):null;
 return {schema,synthetic:true,authorization:false,finalLocked:true,expectedGroups:1024,
   receivedGroups:seen.size,completeSeedBlocks:blocks.length,expectedSeedBlocks:128,
   complete,missing:report.missing,syntheticMetrics:complete?['issued','achieved','survival','hunterPoints'].map((metric,k)=>({metric,mean:avg(blocks.map(v=>v[k])),...ci[k]})):null,
   adoption:'not-authorized-synthetic-only'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [cmd,out,id,...extra]=process.argv.slice(2);if(extra.length)throw Error('unexpected arguments');
 if(cmd==='plan'&&!out&&!id)console.log(JSON.stringify(lockedPlan()));
 else if(cmd==='fixture'&&out&&id)console.log(JSON.stringify(saveFixture(out,id)));
 else if(cmd==='fixture-all'&&out&&!id){for(const g of plan)saveFixture(out,g.id);console.log(JSON.stringify(analyzeFixtures(collectFixtures(out))));}
 else if(cmd==='collect'&&out&&!id)console.log(JSON.stringify(collectFixtures(out)));
 else if(cmd==='analyze'&&out&&!id)console.log(JSON.stringify(analyzeFixtures(collectFixtures(out))));
 else throw Error('synthetic preflight only: plan | fixture DIR ID | fixture-all DIR | collect DIR | analyze DIR');
}
