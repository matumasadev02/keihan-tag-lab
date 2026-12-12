// Fixed real observation report -> research-only time policy. No live issuance.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,isAbsolute,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {checkPoiTimePolicy} from './poi-time-policy.mjs';
import {profiles,settingsFor} from '../phase5-design/long-balance.mjs';
const HEAD='61e67deab9607f373777da93ec560187e695e7b9';
const SHA='e6412cb880034c8de43413a5a5c22b376b1502f5cb2afa6459bfb63d4b7b307c';
const STATIONS=['kh_gion_shijo','kh_rokujizo','kh_uji'];
const COUNTS=[9,2,1];
const hash=b=>createHash('sha256').update(b).digest('hex');
const unknown=stationId=>({stationId,status:'unknown',times:null,missionEligible:false});
const requireThat=(ok,msg)=>{if(!ok)throw new Error(msg);};
const positiveId=n=>Number.isSafeInteger(n)&&n>0;
export function parseCases(report){
 requireThat(report.schema==='phase5-observation-point-probes-v1'&&report.head===HEAD&&report.missionEligible===false&&report.publicProposal===null&&report.roundTripCount===29&&report.stationCases.length===3,'fixed report scope');
 return STATIONS.map((stationId,i)=>{
   const c=report.stationCases.find(x=>x.stationId===stationId);
   requireThat(c?.missionEligible===false&&c.selected.length===3,'fixed station case');
   const starts=[...new Set(c.pairs.map(p=>p.startNodeId))].sort((a,b)=>a-b);
   requireThat(starts.length===COUNTS[i]&&starts.every(positiveId),'fixed starts');
   const ids=new Set(),keys=new Set();
   for(const row of c.selected){
     requireThat(row.missionEligible===false&&row.stationId===stationId&&positiveId(row.poiNodeId)&&!ids.has(row.poiNodeId),'fixed POI');
     ids.add(row.poiNodeId);
   }
   for(const p of c.pairs){
     const key=JSON.stringify([p.startNodeId,p.poiNodeId]);
     const row=c.selected.find(x=>x.poiNodeId===p.poiNodeId);
     const opt=row?.options.find(o=>o.status==='no-mapped-way-conflict-found');
     requireThat(!keys.has(key)&&ids.has(p.poiNodeId)&&p.missionEligible===false&&p.stationOwnership==='unknown'&&p.permissionStatus==='unknown'&&p.visibilityStatus==='unknown'&&opt?.observationNodeId===p.observationNodeId&&opt.missionEligible===false,'fixed pair scope');
     keys.add(key);
     requireThat(p.roundTripResearchPath===(p.outbound.status==='research-path-found'&&p.returnRoute.status==='research-path-found'),'route status');
     if(p.roundTripResearchPath)for(const d of [p.outbound,p.returnRoute])requireThat(Number.isFinite(d.assumedWalkSeconds)&&d.assumedWalkSeconds>=0,'walk duration');
   }
   return {...c,starts};
 });
}
// Explicit scenario: either every recorded start must work or one designated
// start per station is assumed. Missing paths and time caps remain unknown.
export function candidatesFor(cases,designation={},enableAssumption=false){
 const seen=new Set(),out=[];
 for(const c of cases)for(const row of c.selected){
   const candidateId='osm:node:'+row.poiNodeId;
   requireThat(!seen.has(candidateId),'duplicate typed identity');seen.add(candidateId);
   const stationId=c.stationId;
   const starts=designation[stationId]===undefined?c.starts:[designation[stationId]];
   requireThat(starts.every(n=>c.starts.includes(n)),'unrecorded start');
   const pairs=starts.map(n=>c.pairs.find(p=>p.startNodeId===n&&p.poiNodeId===row.poiNodeId));
   let a=unknown(stationId);
   if(enableAssumption&&pairs.every(p=>p?.roundTripResearchPath===true)){
     const outboundSeconds=Math.ceil(Math.max(...pairs.map(p=>p.outbound.assumedWalkSeconds)));
     const returnSeconds=Math.ceil(Math.max(...pairs.map(p=>p.returnRoute.assumedWalkSeconds)));
     if(outboundSeconds<=600&&returnSeconds<=600)a={stationId,status:'explicit-research-assumption',
       assumptionId:'observation-v1:'+starts.join(','),times:{exitSeconds:15,outboundSeconds,dwellSeconds:30,returnSeconds,reentrySeconds:15},missionEligible:false};
   }
   out.push({candidateId,confirmed:false,missionEligible:false,associations:[a]});
 }
 return out;
}
export function run(report){
 const cases=parseCases(report);
 const two=cases.slice(0,2),both=STATIONS.slice(0,2);
 const scenarios=[
   {id:'unknown-only',initialStations:both,candidates:candidatesFor(two)},
   {id:'empty',initialStations:both,candidates:[]},
   {id:'all-recorded-starts',initialStations:both,candidates:candidatesFor(two,{},true)},
   {id:'uji-unreachable',initialStations:[STATIONS[2]],candidates:candidatesFor([cases[2]],{},true)}
 ];
 // Enumerate ALL fixed recorded start combinations in ID order, not only
 // successes. Development sensitivity, not an optimized entrance selection.
 for(const a of two[0].starts)for(const b of two[1].starts){
   const designation={[both[0]]:a,[both[1]]:b};
   const candidates=candidatesFor(two,designation,true);
   scenarios.push({id:'designated-'+a+'-'+b,designation,initialStations:both,candidates});
 }
 const rows=[];
 for(const teamCount of [2,3]){
   const settings=settingsFor(profiles.find(p=>p.id==='reference'),'public-greedy',teamCount);
   for(const s of scenarios){
     for(const deadline of (s.designation?[600,30]:[600])){
       const common={board:settings.board,at:0,start:0,cap:settings.clock.T,deadline,initialStations:s.initialStations,
         history:[],waitSeconds:settings.clock.waitSeconds,maxStates:10000,maxSets:10000,candidates:s.candidates};
       const result=checkPoiTimePolicy(common);
       requireThat(result.missionEligible===false&&result.publicProposal===null,'issuance guard');
       if(['unknown-only','empty','uji-unreachable'].includes(s.id)||deadline===30)
         requireThat(result.kind!=='feasible-under-assumptions','negative control');
       // The actual-state input boundary is a rejection test, not a game replay.
       let rejected=false;try{checkPoiTimePolicy({...common,actualState:{stationId:s.initialStations[0]}});}catch(e){rejected=e instanceof TypeError;}
       requireThat(rejected,'private input accepted');
       rows.push({teamCount,scenario:s.id,designation:s.designation??null,deadline,initialStations:s.initialStations,
         candidates:s.candidates,result,privateInputRejected:rejected});
     }
   }
 }
 return rows;
}
function main(){
 const [input,out]=process.argv.slice(2);
 requireThat(process.argv.length===4&&isAbsolute(input)&&realpathSync(input)===input&&isAbsolute(out)&&resolve(out)===out&&realpathSync(dirname(out))===dirname(out),'absolute paths required');
 const repo=realpathSync(fileURLToPath(new URL('../../',import.meta.url)));
 requireThat(!out.startsWith(repo+sep)&&out!==input,'separate output required');
 const git=(...a)=>execFileSync('git',a,{cwd:repo,encoding:'utf8'}).trim();
 requireThat(!git('status','--porcelain'),'clean checkout required');
 const head=git('rev-parse','HEAD');git('merge-base','--is-ancestor',HEAD,head);
 const raw=readFileSync(input);
 requireThat(raw.length===421774&&hash(raw)===SHA,'fixed input hash');
 const rows=run(JSON.parse(raw));
 requireThat(hash(readFileSync(input))===SHA&&git('rev-parse','HEAD')===head&&!git('status','--porcelain'),'input changed');
 writeFileSync(out,JSON.stringify({schema:'phase5-observation-time-handoff-v1',head,inputSha256:SHA,rows,
  missionEligible:false,publicProposal:null,limitations:['explicit 15/30/15 second exit/dwell/reentry assumptions; both walking directions rounded up',
   'designated entrance sensitivity includes all recorded combinations; not an actual station ownership claim',
   'fixed 59 station public support, 2/3 team configuration only; no full match, live issuance, M1/M2/M3 integration or secret-state replay']},null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(rows.map(({teamCount,scenario,deadline,result})=>({teamCount,scenario,deadline,kind:result.kind}))));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main();
