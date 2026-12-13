// Exhaustive bounded minimum-cardinality research candidate set comparison.
// A set means alternatives (visit any one), not a requirement to visit all.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,isAbsolute,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {checkPoiTimePolicy} from './poi-time-policy.mjs';
import {profiles,settingsFor} from '../phase5-design/long-balance.mjs';
const HEAD='2838966bd774d31942a2ec8d4e400349fc082b97';
const SHA='9598fe6c8b457fab75a6999f4d371f110d09631b5e02c8c0e8563e8a06664ae4';
const OBS='e6412cb880034c8de43413a5a5c22b376b1502f5cb2afa6459bfb63d4b7b307c';
const COMMON_SHA='601678075581b6b774fc9a3b583e3dac495eabe1018d7f6bd56a91572562b2bf';
const COMMON_HEAD='f783486d632ad9df5bb63531789aec747c92d2b9';
const hash=b=>createHash('sha256').update(b).digest('hex');
const need=(ok,msg)=>{if(!ok)throw new Error(msg);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const countBits=mask=>{let n=0;for(;mask;mask>>>=1)n+=mask&1;return n;};
export function minimumSets(candidates,verify){
 need(Array.isArray(candidates)&&candidates.length<=6,'fixed candidate bound');
 const ordered=[...candidates].sort((a,b)=>cmp(a.candidateId,b.candidateId));
 need(new Set(ordered.map(c=>c.candidateId)).size===ordered.length&&ordered.every(c=>typeof c.candidateId==='string'&&c.confirmed===false&&c.missionEligible===false),'research catalogue');
 const masks=Array.from({length:(1<<ordered.length)-1},(_,i)=>i+1).sort((a,b)=>countBits(a)-countBits(b)||a-b);
 const checks=[];
 for(const mask of masks){
   const subset=ordered.filter((_,i)=>mask&(1<<i));
   const result=verify(subset);
   need(result.missionEligible===false&&result.publicProposal===null,'issuance guard');
   checks.push({mask,cardinality:subset.length,candidateIds:subset.map(c=>c.candidateId),result});
 }
 const positives=checks.filter(c=>c.result.kind==='feasible-under-assumptions');
 const unresolved=checks.filter(c=>!['feasible-under-assumptions','infeasible','no-time-qualified-candidate'].includes(c.result.kind));
 const violations=[];
 for(const p of positives)for(const c of checks){
   if((c.mask&p.mask)===p.mask&&['infeasible','no-time-qualified-candidate'].includes(c.result.kind))
     violations.push([p.mask,c.mask]);
 }
 const min=positives.length?Math.min(...positives.map(p=>p.cardinality)):null;
 const complete=unresolved.length===0&&violations.length===0;
 return {candidateIds:ordered.map(c=>c.candidateId),checks,unresolvedCount:unresolved.length,
   monotonicityViolations:violations,minimumCardinality:complete?min:null,
   minimumSets:complete&&min!==null?positives.filter(c=>c.cardinality===min).map(c=>c.candidateIds):[],
   status:!complete?'unresolved':min===null?'no-feasible-set':'minimum-proved-under-assumptions',
   missionEligible:false,publicProposal:null};
}
export function run(report,prior){
 need(report.schema==='phase5-observation-time-handoff-v1'&&report.head===HEAD&&report.inputSha256===OBS&&report.rows.length===80&&report.missionEligible===false&&report.publicProposal===null,'fixed handoff');
 need(prior.schema==='phase5-f8-common-catalogue-v1'&&prior.head===COMMON_HEAD&&prior.inputSha256===SHA&&prior.rows.length===80&&prior.missionEligible===false&&prior.publicProposal===null,'fixed common report');
 const key=r=>JSON.stringify([r.teamCount,r.scenario,r.deadline]);
 const by=new Map(prior.rows.map(r=>[key(r),r]));need(by.size===80,'prior duplicate');
 const seen=new Set(),rows=[];
 for(const row of report.rows){
   const k=key(row),old=by.get(k);
   need(old&&!seen.has(k)&&[2,3].includes(row.teamCount)&&old.priorKind===row.result.kind&&row.privateInputRejected===true&&row.result.missionEligible===false&&row.result.publicProposal===null,'prior row mismatch');seen.add(k);
   const settings=settingsFor(profiles.find(p=>p.id==='reference'),'public-greedy',row.teamCount);
   const common={board:settings.board,at:0,start:0,cap:settings.clock.T,deadline:row.deadline,initialStations:row.initialStations,
     history:[],waitSeconds:settings.clock.waitSeconds,maxStates:10000,maxSets:10000};
   const result=minimumSets(row.candidates,candidates=>checkPoiTimePolicy({...common,candidates}));
   const lookup=new Map(result.checks.map(c=>[JSON.stringify(c.candidateIds),c.result.kind]));
   for(const t of old.templates){
     const checked=old.result.checked.find(c=>c.id===t.id);
     need(checked&&lookup.get(JSON.stringify([...t.candidateIds].sort(cmp)))===checked.result.kind,'prior template verdict mismatch');
   }
   const full=result.checks.find(c=>c.cardinality===row.candidates.length);
   need((full?.result.kind??'no-time-qualified-candidate')===row.result.kind,'full-set regression');
   rows.push({teamCount:row.teamCount,scenario:row.scenario,deadline:row.deadline,priorKind:row.result.kind,
     priorTemplateCount:old.templates.length,result});
 }
 return rows;
}
function main(){
 const [input,previous,out]=process.argv.slice(2);
 need(process.argv.length===5&&[input,previous,out].every(isAbsolute)&&[input,previous].every(p=>realpathSync(p)===p)&&resolve(out)===out&&realpathSync(dirname(out))===dirname(out),'absolute paths');
 const repo=realpathSync(fileURLToPath(new URL('../../',import.meta.url)));
 need(!out.startsWith(repo+sep)&&out!==input&&out!==previous,'separate output');
 const git=(...a)=>execFileSync('git',a,{cwd:repo,encoding:'utf8'}).trim();
 need(!git('status','--porcelain'),'clean checkout');
 const head=git('rev-parse','HEAD');git('merge-base','--is-ancestor',COMMON_HEAD,head);
 const raw=readFileSync(input),old=readFileSync(previous);
 need(hash(raw)===SHA&&hash(old)===COMMON_SHA,'fixed input hash');
 const rows=run(JSON.parse(raw),JSON.parse(old));
 need(hash(readFileSync(input))===SHA&&hash(readFileSync(previous))===COMMON_SHA&&git('rev-parse','HEAD')===head&&!git('status','--porcelain'),'input changed');
 writeFileSync(out,JSON.stringify({schema:'phase5-f8-minimum-set-v1',head,inputSha256:{handoff:SHA,common:COMMON_SHA},rows,
  missionEligible:false,publicProposal:null,limitations:['maximum 63 nonempty subsets per row, each 10000 nodes and sets, no early success stop',
   'minimum cardinality only for fixed public support and explicit time assumptions; not actual site permission or visit-all',
   'any unresolved verdict or monotonicity contradiction suppresses minimum claim; no live issuance or actual match replay']},null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({rows:rows.length,checks:rows.reduce((n,r)=>n+r.result.checks.length,0),
   minima:rows.filter(r=>r.result.minimumCardinality!==null).length,unresolved:rows.filter(r=>r.result.status==='unresolved').length}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main();
