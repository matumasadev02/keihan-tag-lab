// F8 research catalogue adapter. Do not treat station-presence fixtures as POIs.
// Equal dummy scores exercise selection wiring only; no M2 difficulty claim.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,isAbsolute,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
import {checkPoiTimePolicy} from './poi-time-policy.mjs';
import {selectScoredFixture} from './m2-selector.mjs';
import {makeReplayRequest} from './m3-replay.mjs';
import {profiles,settingsFor} from '../phase5-design/long-balance.mjs';

const HEAD='2838966bd774d31942a2ec8d4e400349fc082b97';
const SHA='9598fe6c8b457fab75a6999f4d371f110d09631b5e02c8c0e8563e8a06664ae4';
const OBS='e6412cb880034c8de43413a5a5c22b376b1502f5cb2afa6459bfb63d4b7b307c';
const hash=b=>createHash('sha256').update(b).digest('hex');
const need=(ok,msg)=>{if(!ok)throw new Error(msg);};
const compare=(a,b)=>a<b?-1:a>b?1:0;
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export function catalogue(candidates){
 need(Array.isArray(candidates)&&candidates.length<=9,'fixed POI catalogue limit');
 const ids=new Set(),byStation=new Map();
 const ordered=[...candidates].sort((a,b)=>compare(a.candidateId,b.candidateId));
 for(const c of ordered){
   need(/^osm:node:[1-9][0-9]*$/.test(c.candidateId)&&!ids.has(c.candidateId)&&c.confirmed===false&&c.missionEligible===false&&
     Array.isArray(c.associations)&&c.associations.length===1&&c.associations[0].missionEligible===false,'research candidate');
   ids.add(c.candidateId);
   const station=c.associations[0].stationId;
   if(!byStation.has(station))byStation.set(station,[]);
   byStation.get(station).push(c);
 }
 const templates=ordered.map((c,i)=>({id:'fixture-single-'+i,candidates:[c]}));
 const first=[...byStation.entries()].sort((a,b)=>compare(a[0],b[0])).map(([,cs])=>cs[0]);
 if(first.length>=2)templates.push({id:'fixture-multi-first',candidates:first});
 // Include original full candidate set to reproduce the previous policy outcome.
 if(ordered.length)templates.push({id:'fixture-all',candidates:ordered});
 return templates;
}
export function replaySubset(request,response){
 // Mirror the existing offline M3 envelope; only synthetic IDs, never POI IDs.
 if(!exact(response,['status','text']))return {status:'invalid',ids:request.candidateIds};
 if(['unavailable','cost-limit'].includes(response.status)&&response.text===null)
   return {status:response.status,ids:request.candidateIds};
 if(response.status!=='ok'||typeof response.text!=='string'||Buffer.byteLength(response.text,'utf8')>4096)
   return {status:'invalid',ids:request.candidateIds};
 let v;try{v=JSON.parse(response.text)}catch{return {status:'invalid',ids:request.candidateIds};}
 if(!exact(v,['candidateIds'])||!Array.isArray(v.candidateIds)||v.candidateIds.length>64||
   new Set(v.candidateIds).size!==v.candidateIds.length||
   v.candidateIds.some(id=>typeof id!=='string'||!request.candidateIds.includes(id)))
   return {status:'invalid',ids:request.candidateIds};
 return {status:'accepted',ids:[...v.candidateIds].sort()};
}
export function verifyCatalogue(common,templates){
 const checked=[];
 for(const t of [...templates].sort((a,b)=>compare(a.id,b.id))){
   const result=checkPoiTimePolicy({...common,candidates:t.candidates});
   need(result.missionEligible===false&&result.publicProposal===null,'issuance guard');
   checked.push({id:t.id,result});
 }
 const budget=checked.some(c=>c.result.kind==='budget-exhausted');
 return {checked,budget};
}
export function selectVerified({verified,ids,method,seed,slot,at}){
 const subset=verified.checked.filter(t=>ids.includes(t.id));
 need(subset.length===ids.length,'unknown verified template');
 const budget=subset.some(t=>t.result.kind==='budget-exhausted');
 const feasible=budget?[]:subset.filter(t=>t.result.kind==='feasible-under-assumptions');
 const draw=selectScoredFixture({candidates:feasible.map(t=>({id:t.id,scores:[500,500,500]})),
   weights:[1,1,1],seed,method});
 return {internalStatus:budget?'budget-exhausted':draw.selectedId?'research-selected':'no-verified-candidate',
   internalSelectedId:draw.selectedId,nextSeed:draw.nextSeed,verifiedIds:feasible.map(t=>t.id),
   publicOutput:{slot,at,proposal:null},missionEligible:false};
}
const ok=ids=>({status:'ok',text:JSON.stringify({candidateIds:ids})});
export function compareModes({common,templates,seed=42,slot=0}){
 const request=makeReplayRequest({slot,at:common.at,deadline:common.deadline,templates});
 // Every template must pass the same time policy. Cached internal verdicts
 // are scoped to this immutable public input, not to an actual secret state.
 const verified=verifyCatalogue(common,templates);
 const choose=(ids,method)=>selectVerified({verified,ids,method,seed,slot,at:common.at});
 const m1=choose(request.candidateIds,'M1'),m2=choose(request.candidateIds,'M2a');
 const responses=[['all',ok(request.candidateIds)],['empty',ok([])],
   ['single',ok(request.candidateIds.slice(0,1))],
   ['unknown',ok(['fixture-unknown'])],['unavailable',{status:'unavailable',text:null}],
   ['cost-limit',{status:'cost-limit',text:null}]];
 const m3=responses.map(([condition,response])=>{
   const replay=replaySubset(request,response);
   const result=choose(replay.ids,'M2a');
   if(condition==='all'||replay.status!=='accepted')need(isDeepStrictEqual(result,m2),'fallback mismatch');
   if(condition==='empty')need(result.internalSelectedId===null,'empty proposal');
   return {condition,replayStatus:replay.status,result};
 });
 for(const result of [m1,m2,...m3.map(x=>x.result)]){
   need(result.publicOutput.proposal===null&&result.missionEligible===false&&result.nextSeed===m1.nextSeed,'public or seed guard');
   need(result.internalSelectedId===null||result.verifiedIds.includes(result.internalSelectedId),'unverified selection');
 }
 return {request,checked:verified.checked,m1,m2,m3};
}
// Explicit projection boundary. These are paired input fixtures, not actual
// engine match states or a claim about real notification timing.
export function project(envelope){
 if(!exact(envelope,['publicInput','privateState']))throw new TypeError('fixture envelope');
 return envelope.publicInput;
}
export function run(report){
 need(report.schema==='phase5-observation-time-handoff-v1'&&report.head===HEAD&&report.inputSha256===OBS&&
   report.missionEligible===false&&report.publicProposal===null&&report.rows.length===80,'fixed handoff scope');
 const keys=new Set(),rows=[];
 for(const row of report.rows){
   const key=JSON.stringify([row.teamCount,row.scenario,row.deadline]);
   need(!keys.has(key)&&[2,3].includes(row.teamCount)&&row.privateInputRejected===true&&
     row.result.publicProposal===null&&row.result.missionEligible===false,'fixed row scope');keys.add(key);
   const settings=settingsFor(profiles.find(p=>p.id==='reference'),'public-greedy',row.teamCount);
   const common={board:settings.board,at:0,start:0,cap:settings.clock.T,deadline:row.deadline,
     initialStations:row.initialStations,history:[],waitSeconds:settings.clock.waitSeconds,maxStates:10000,maxSets:10000};
   const templates=catalogue(row.candidates);
   const publicInput={common,templates,seed:42,slot:0};
   const a={publicInput,privateState:{runnerStation:row.initialStations[0],sub:'fixture-a'}};
   const b={publicInput,privateState:{runnerStation:row.initialStations.at(-1),sub:'fixture-b'}};
   const result=compareModes(project(a));
   const other=compareModes(project(b));
   need(isDeepStrictEqual(result,other),'paired projection mismatch');
   const all=result.checked.find(t=>t.id==='fixture-all');
   if(all)need(all.result.kind===row.result.kind,'prior time policy mismatch');
   else need(row.result.kind==='no-time-qualified-candidate','empty prior mismatch');
   rows.push({teamCount:row.teamCount,scenario:row.scenario,deadline:row.deadline,priorKind:row.result.kind,
     templates:templates.map(t=>({id:t.id,candidateIds:t.candidates.map(c=>c.candidateId)})),
     result,pairedProjectionEqual:true,distinctRunnerStation:a.privateState.runnerStation!==b.privateState.runnerStation});
 }
 return rows;
}
function main(){
 const [input,out]=process.argv.slice(2);
 need(process.argv.length===4&&isAbsolute(input)&&realpathSync(input)===input&&isAbsolute(out)&&resolve(out)===out&&realpathSync(dirname(out))===dirname(out),'absolute paths required');
 const repo=realpathSync(fileURLToPath(new URL('../../',import.meta.url)));
 need(!out.startsWith(repo+sep)&&out!==input,'separate output');
 const git=(...a)=>execFileSync('git',a,{cwd:repo,encoding:'utf8'}).trim();
 need(!git('status','--porcelain'),'clean checkout');
 const head=git('rev-parse','HEAD');git('merge-base','--is-ancestor',HEAD,head);
 const raw=readFileSync(input);need(raw.length===314658&&hash(raw)===SHA,'fixed report hash');
 const rows=run(JSON.parse(raw));
 need(hash(readFileSync(input))===SHA&&git('rev-parse','HEAD')===head&&!git('status','--porcelain'),'input changed');
 writeFileSync(out,JSON.stringify({schema:'phase5-f8-common-catalogue-v1',head,inputSha256:SHA,rows,missionEligible:false,publicProposal:null,
   limitations:['common time policy and existing selector arithmetic only; equal dummy scores do not evaluate M2 difficulty',
     'M3 fixed offline response envelope with synthetic IDs; cached verdicts; no network or LLM evaluation',
     'paired projection fixtures at the same empty public history; not actual matches, actual notification timing, or full M1/M2/M3 engine integration']},null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({rows:rows.length,selected:rows.filter(r=>r.result.m2.internalSelectedId!==null).length,pairedProjectionEqual:rows.filter(r=>r.pairedProjectionEqual).length}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main();
