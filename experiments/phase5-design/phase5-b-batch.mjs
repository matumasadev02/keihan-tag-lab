// Development-only persistence for the B pilot. One operator/runtime per output directory.
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync,existsSync,readFileSync,readdirSync,openSync,writeFileSync,fsyncSync,closeSync,renameSync,unlinkSync,rmdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {planGroups,protocolHash,runGroup} from './phase5-b-pilot.mjs';

export const plan=planGroups(),groupSchema='phase5-b-pilot-record-v1',collectionSchema='phase5-b-pilot-collection-v1';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sha=b=>createHash('sha256').update(b).digest('hex');
export function origin(){
 const git=(...a)=>execFileSync('git',a,{encoding:'utf8'}).trim();
 if(process.version!=='v22.14.0'||process.platform!=='linux'||process.arch!=='x64'||git('status','--porcelain','--untracked-files=no'))throw Error('Clean Linux x64 Node 22.14.0 checkout required');
 return {commit:git('rev-parse','HEAD'),protocolHash,node:process.version,platform:process.platform,arch:process.arch};
}
export function checkOrigin(o){
 if(!o||!/^[a-f0-9]{40}$/.test(o.commit)||o.protocolHash!==protocolHash||o.node!=='v22.14.0'||o.platform!=='linux'||o.arch!=='x64')throw Error('origin mismatch');
}
const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0);
function fraction(x){if(typeof x!=='string'||!/^\d+\/\d+$/.test(x))throw Error('score fraction');const [n,d]=x.split('/').map(Number);if(!d||!Number.isFinite(n/d))throw Error('score fraction');return n/d;}
const close=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<1e-10;
// Recompute from stored innings and exact score fields, not from reported metrics.
// This is a consistency check, not an independent replay of match actions.
export function metricsFromRow(row,g){
 if(typeof row.normal!=='boolean'||typeof row.kind!=='string'||!Array.isArray(row.innings)||!Number.isFinite(row.elapsedMs)||row.elapsedMs<0||!Number.isFinite(row.maxRssKiB)||row.maxRssKiB<0)throw Error('row shape');
 if(!row.normal){if(row.metrics!==null)throw Error('abnormal metrics must be null');return null;}
 if(row.kind!=='normal'||row.innings.length!==g.teamCount||new Set(row.innings.map(i=>i.runner)).size!==g.teamCount)throw Error('normal inning count');
 const teams=['A','B','C'].slice(0,g.teamCount);
 for(const i of row.innings){
   if(!teams.includes(i.runner)||!Array.isArray(i.hunters)||!same([...i.hunters].sort(),teams.filter(t=>t!==i.runner))||i.T!==1800||
      !Number.isSafeInteger(i.L)||i.L<0||i.L>i.T||![0,1].includes(i.issued)||![0,1].includes(i.achieved)||i.achieved>i.issued||
      (i.issued===1&&i.proposalStatus!=='proposed'))throw Error('normal inning fields');
 }
 let hunterPoints;
 if(g.teamCount===2){
   hunterPoints=16*sum(row.innings,i=>{const h=fraction(i.score?.hunter);if(!close(h,(i.T-i.L)/i.T))throw Error('pair score mismatch');return h;});
 }else{
   if(row.scoreUnitDenominator!==3600||!row.hunterTotals||!same(Object.keys(row.hunterTotals).sort(),teams))throw Error('three-team score fields');
   const totals=Object.fromEntries(teams.map(t=>[t,0n]));
   for(const i of row.innings){
     if(!i.allocation||!same(Object.keys(i.allocation).sort(),teams)||String(i.allocation[i.runner])!=='0')throw Error('allocation fields');
     let n=0n;
     for(const t of i.hunters){const x=i.allocation[t];if(!/^\d+$/.test(String(x)))throw Error('allocation value');totals[t]+=BigInt(x);n+=BigInt(x);}
     if(n!==BigInt(i.reason==='capture'?32*(i.T-i.L):0))throw Error('allocation conservation');
   }
   if(teams.some(t=>String(totals[t])!==String(row.hunterTotals[t])))throw Error('hunter totals mismatch');
   hunterPoints=sum(teams,t=>Number(totals[t]))/row.scoreUnitDenominator;
 }
 return {issued:sum(row.innings,i=>i.issued)/g.teamCount,achieved:sum(row.innings,i=>i.achieved)/g.teamCount,
  survival:sum(row.innings,i=>i.L)/(1800*g.teamCount),captures:sum(row.innings,i=>+(i.reason==='capture'))/g.teamCount,hunterPoints};
}
export function check(record,g,o){
 checkOrigin(o);
 if(!record||record.schema!==groupSchema||!same(record.origin,o)||!same(record.group,g)||!Array.isArray(record.rows)||record.rows.length!==4)throw Error('record mismatch');
 for(let i=0;i<4;i++){
   const row=record.rows[i];if(!same(row.condition,g.conditions[i]))throw Error('condition mismatch');
   const m=metricsFromRow(row,g);
   if(m!==null&&(!row.metrics||!same(Object.keys(row.metrics).sort(),Object.keys(m).sort())||Object.keys(m).some(k=>!close(row.metrics[k],m[k]))))throw Error('stored metric mismatch');
 }
 return record;
}
const recordPath=(out,g)=>join(out,g.id+'.json');
function read(out,g,o){const bytes=readFileSync(recordPath(out,g));return {record:check(JSON.parse(bytes),g,o),sha256:sha(bytes)};}
export function run(out,id,{getOrigin=origin,execute=runGroup}={}){
 const g=plan.find(g=>g.id===id);if(!g)throw Error('unknown development group; final locked');
 const o=getOrigin();checkOrigin(o);mkdirSync(out,{recursive:true});
 const file=recordPath(out,g);
 if(existsSync(file))return read(out,g,o).record;
 // Per-group guard in addition to outer notebook lock. Never remove stale locks.
 const lock=join(out,'.'+id+'.lock');mkdirSync(lock);
 let tmp=null;
 try{
   if(existsSync(file))return read(out,g,o).record;
   const record=check({schema:groupSchema,origin:o,group:g,rows:execute(g)},g,o);
   const bytes=Buffer.from(JSON.stringify(record)+'\n');
   tmp=file+'.'+randomUUID()+'.tmp';
   const fd=openSync(tmp,'wx');try{writeFileSync(fd,bytes);fsyncSync(fd);}finally{closeSync(fd);}
   if(existsSync(file))throw Error('unexpected concurrent result');
   renameSync(tmp,file);tmp=null;
   const restored=read(out,g,o);if(restored.sha256!==sha(bytes))throw Error('readback mismatch');
   return restored.record;
 }finally{if(tmp!==null&&existsSync(tmp))unlinkSync(tmp);rmdirSync(lock);}
}
export function collect(out,{getOrigin=origin}={}){
 const o=getOrigin();checkOrigin(o);
 const allowed=new Set(plan.map(g=>g.id+'.json'));
 for(const f of readdirSync(out)){
   if(f.endsWith('.json')&&!allowed.has(f))throw Error('unexpected group file '+f);
   if(f.endsWith('.tmp')||f.endsWith('.lock'))throw Error('unfinished group write; inspect after stopping all workers');
 }
 const entries=plan.filter(g=>existsSync(recordPath(out,g))).map(g=>read(out,g,o));
 return {schema:collectionSchema,origin:o,finalLocked:true,expectedGroups:plan.length,expectedMatches:256,
  missing:plan.filter(g=>!existsSync(recordPath(out,g))).map(g=>g.id),records:entries.map(x=>x.record),
  fileHashes:Object.fromEntries(entries.map(x=>[x.record.group.id,x.sha256]))};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [cmd,out,id,...extra]=process.argv.slice(2);if(extra.length)throw Error('unexpected arguments');
 let r;
 if(cmd==='plan'&&!out&&!id)r={protocolHash,finalLocked:true,groups:plan,expectedMatches:256};
 else if(cmd==='run'&&out&&id)r=run(out,id);
 else if(cmd==='collect'&&out&&!id)r=collect(out);
 else throw Error('usage: phase5-b-batch.mjs plan | run DIR DEVELOPMENT_GROUP | collect DIR');
 console.log(JSON.stringify(r));
}
