import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {modes,profiles,runBalanceCase,summarizeBalance} from './long-balance.mjs';
export const protocol=Object.freeze({id:'phase5-balance-v1',development:{first:100054,count:8},final:{first:200000,count:128,locked:true},teams:[2,3],encounter:'verified',profiles:profiles.map(p=>({...p})),modes:[...modes],predictionOptions:Object.freeze({aggregatePredictionContext:true,maxPredictionStates:20000})});
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const protocolHash=hash(protocol);
export function buildGroups({split='development',shards=1,index=0}={}){
 if(!['development','final'].includes(split)||!Number.isSafeInteger(shards)||shards<1||!Number.isSafeInteger(index)||index<0||index>=shards)throw new TypeError('shard');
 const pool=protocol[split],groups=[];
 for(let i=0;i<pool.count;i++)for(const profile of protocol.profiles)for(const teamCount of protocol.teams){
   const seed=pool.first+i,key=JSON.stringify([split,profile.id,teamCount,seed,protocol.encounter]);
   groups.push({key,id:hash(key).slice(0,24),profile,teamCount,seed,encounter:protocol.encounter,modes:[...protocol.modes]});
 }
 return groups.filter((_,i)=>i%shards===index);
}
function provenance(){
 const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
 if(git('status','--porcelain','--untracked-files=no'))throw new Error('tracked working tree must be clean');
 if(Number(process.versions.node.split('.')[0])!==22)throw new Error('Node 22 required');
 return {commit:git('rev-parse','HEAD'),protocolHash,node:process.version,platform:process.platform,arch:process.arch};
}
function check(record,group,origin){
 if(record.schema!=='phase5-balance-group-v1'||JSON.stringify(record.origin)!==JSON.stringify(origin)||record.key!==group.key||!Array.isArray(record.rows)||record.rows.length!==group.modes.length||
   record.rows.some((r,i)=>r.profile!==group.profile.id||r.teamCount!==group.teamCount||r.seed!==group.seed||r.encounter!==group.encounter||r.mode!==group.modes[i]))throw new Error('mismatched or incomplete group');
 return record.rows;
}
export function runShard({out,shards,index,split='development'}){
 if(split!=='development')throw new Error('final split locked; freeze protocol in a separately reviewed change');
 const origin=provenance(),groups=buildGroups({split,shards,index});
 mkdirSync(out,{recursive:true});
 for(const group of groups){
   const path=join(out,group.id+'.json');
   if(existsSync(path)){check(JSON.parse(readFileSync(path,'utf8')),group,origin);continue;}
   const rows=group.modes.map(mode=>runBalanceCase({...group,mode,predictionOptions:protocol.predictionOptions}));
   const record={schema:'phase5-balance-group-v1',origin,key:group.key,rows};
   check(record,group,origin);
   const tmp=path+'.'+process.pid+'.tmp';writeFileSync(tmp,JSON.stringify(record)+'\n',{flag:'wx'});renameSync(tmp,path);
 }
 return {origin,groups:groups.length,trials:groups.length*protocol.modes.length};
}
export function collect({out,split='development'}){
 if(split!=='development')throw new Error('final split locked');
 const groups=buildGroups({split}),known=new Set(groups.map(g=>g.id+'.json')),rows=[],missing=[];
 let origin=null;
 for(const f of readdirSync(out))if(f.endsWith('.json')&&!known.has(f))throw new Error('unexpected group file '+f);
 for(const group of groups){
   const path=join(out,group.id+'.json');
   if(!existsSync(path)){missing.push(group.key);continue;}
   const r=JSON.parse(readFileSync(path,'utf8'));
   origin??=r.origin;
   if(origin?.protocolHash!==protocolHash)throw new Error('protocol hash mismatch');
   rows.push(...check(r,group,origin));
 }
 return {schema:'phase5-balance-collection-v1',origin,expected:groups.length,complete:groups.length-missing.length,missing,summary:summarizeBalance(rows),rows:rows.map(({audit,...r})=>r)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [cmd,out,shards='1',index='0']=process.argv.slice(2);
 if(!out||!['run','collect','plan'].includes(cmd))throw new Error('usage: balance-batch.mjs run|collect|plan OUTPUT [SHARDS INDEX]');
 const r=cmd==='run'?runShard({out,shards:Number(shards),index:Number(index)}):cmd==='collect'?collect({out}):{protocol,protocolHash,developmentGroups:buildGroups().length,finalReservedGroups:buildGroups({split:'final'}).length};
 console.log(JSON.stringify(r,null,2));
}
