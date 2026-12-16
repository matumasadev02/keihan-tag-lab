// Offline POI shadow replay on the existing fixed 59-station control history.
// No POI proposal is promoted to a public station visit or live main plan.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,isAbsolute,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {profiles,settingsFor} from '../phase5-design/long-balance.mjs';
import {plan,replayFixture59History} from '../phase5-design/multi-slot-59-replay.mjs';
import {convertRegionHistory} from './public-region-history.mjs';
import {catalogue,compareModes,project} from './f8-common-catalogue.mjs';

const HANDOFF_SHA='9598fe6c8b457fab75a6999f4d371f110d09631b5e02c8c0e8563e8a06664ae4';
const MINIMUM_SHA='ed92cf05f69374571ca6efeaa9fd9fbb290b2c6f557eb316a9754b942a2a2f5f';
const MINIMUM_HEAD='a239d557c00dba73f9420f842bde69843adebbef';
const hash=b=>createHash('sha256').update(b).digest('hex');
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const key=r=>JSON.stringify([r.teamCount,r.scenario,r.deadline]);
export function fixedTemplates(handoff,minimum,teamCount){
 need(handoff.rows.length===80&&minimum.rows.length===80&&[2,3].includes(teamCount),'fixed catalogue scope');
 const by=new Map(handoff.rows.map(r=>[key(r),r]));
 need(by.size===80&&new Set(minimum.rows.map(key)).size===80,'unique fixed rows');
 // Select one prior positive scenario by a fixed lexical rule BEFORE generating
 // any match history. This is a development positive control, not held-out data.
 const positives=minimum.rows.filter(r=>r.teamCount===teamCount&&r.deadline===600&&
   r.result.status==='minimum-proved-under-assumptions'&&r.result.minimumCardinality===2)
   .sort((a,b)=>cmp(a.scenario,b.scenario));
 need(positives.length===14,'fixed positive count');
 const picked=positives[0],row=by.get(key(picked));
 need(row&&row.result.kind==='feasible-under-assumptions'&&row.candidates.length===6,'fixed positive source');
 const byId=new Map(row.candidates.map(c=>[c.candidateId,c]));
 const templates=catalogue(row.candidates);
 for(const [i,ids] of picked.result.minimumSets.entries()){
   need(ids.length===2&&new Set(ids).size===2&&ids.every(id=>byId.has(id)),'fixed minimum IDs');
   templates.push({id:'fixture-minimum-'+i,candidates:ids.map(id=>byId.get(id))});
 }
 const unknown=row.candidates.map(c=>({...c,associations:c.associations.map(a=>({stationId:a.stationId,
   status:'unknown',times:null,missionEligible:false}))}));
 templates.push({id:'fixture-unknown-only',candidates:unknown});
 need(templates.length<=12,'template budget');
 return {scenario:picked.scenario,templates};
}

export function shadowSlot(input,templates){
 // Only previously delivered public region frames are converted.
 const history=convertRegionHistory({inningId:input.inningId,runner:input.runner,at:input.at,start:input.start,
   absolute:true,stations:[...input.board.competitionStations],regions:input.regions,frames:input.frames,maxStations:59});
 const common={board:input.board,at:input.at,start:input.start,cap:input.cap,deadline:input.deadline,
   initialStations:input.initialStations,history,waitSeconds:input.waitSeconds,maxStates:10000,maxSets:10000};
 const publicInput={common,templates,seed:input.seed,slot:input.slot};
 // Alternate hidden fixture fields test the projection boundary, not two
 // actual engine states, and do not choose a root of the public support.
 const a=compareModes(project({publicInput,privateState:{runnerStation:'fixture-a',sub:'private-a'}}));
 const b=compareModes(project({publicInput,privateState:{runnerStation:'fixture-b',sub:'private-b'}}));
 need(isDeepStrictEqual(a,b),'paired input mismatch');
 const empty=compareModes({...publicInput,templates:[]});
 const modes=[a.m1,a.m2,...a.m3.map(x=>x.result),empty.m1,empty.m2,...empty.m3.map(x=>x.result)];
 for(const result of modes){
   need(result.missionEligible===false&&result.publicOutput.proposal===null,'public issuance guard');
   need(result.nextSeed===a.m2.nextSeed,'seed guard');
 }
 need(empty.m2.internalSelectedId===null&&a.checked.find(x=>x.id==='fixture-unknown-only')?.result.kind!=='feasible-under-assumptions','negative control');
 return {nextSeed:a.m2.nextSeed,internalStatus:a.m2.internalStatus,publicOutput:a.m2.publicOutput,
   evidence:{historyCount:history.length,historyHash:hash(JSON.stringify(history)),pairedProjectionEqual:true,
     checked:a.checked.map(x=>({id:x.id,...x.result})),m1:a.m1,m2:a.m2,m3:a.m3,emptyStatus:empty.m2.internalStatus}};
}

export function run(handoff,minimum){
 const matches=[],records=[];
 for(const teamCount of plan.teams){
   const {scenario,templates}=fixedTemplates(handoff,minimum,teamCount);
   const settings=settingsFor(profiles.find(p=>p.id===plan.profile),'lookahead',teamCount);
   Object.assign(settings.researchLoop,{missionMode:'fixed',hunterMode:'baseline',runnerMode:'baseline'});
   settings.regionConfig.publicationOffsets=[1,300,601,900,1200,1500];
   const control=createBoardMatch(settings)({teamCount,seed:plan.seed,encounter:plan.encounter});
   const result=control.result;
   const normal=result.kind==='normal'&&!result.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
   matches.push({teamCount,scenario,normal,kind:result.kind,reason:result.reason,sourceHashes:control.manifest.sourceHashes,
     templates:templates.map(t=>({id:t.id,candidateIds:t.candidates.map(c=>c.candidateId)}))});
   for(let j=0;j<teamCount;j++){
     const i=result.boardInnings[j],settled=i?result.innings.find(x=>x.inning===i.inning):null;
     if(!normal||!settled){records.push({teamCount,inning:i?.inning??('i'+(j+1)),status:'not-compared'});continue;}
     const evidence=[];
     const replay=replayFixture59History({settings,inning:i.inning,runner:i.runner,hunters:i.hunters,
       start:i.start,terminal:settled.terminal,frames:i.regionNotices},input=>{
         const r=shadowSlot(input,templates);evidence.push({slot:input.slot,at:input.at,...r.evidence});return r;
       });
     need(replay.projection.mainPlan.length===0&&replay.projection.notices.length===0&&
       replay.projection.slotProjections.every(x=>x.main===null),'POI must not become main plan or notice');
     records.push({teamCount,status:'compared',...replay,evidence});
   }
 }
 need(records.length===5,'fixed innings');
 return {matches,records};
}
function main(){
 const [input,minimum,out]=process.argv.slice(2);
 need(process.argv.length===5&&[input,minimum,out].every(isAbsolute)&&[input,minimum].every(p=>realpathSync(p)===p)&&resolve(out)===out&&realpathSync(dirname(out))===dirname(out),'absolute paths');
 const repo=realpathSync(fileURLToPath(new URL('../../',import.meta.url)));
 need(!out.startsWith(repo+sep)&&out!==input&&out!==minimum,'separate output');
 const git=(...a)=>execFileSync('git',a,{cwd:repo,encoding:'utf8'}).trim();
 need(!git('status','--porcelain'),'clean checkout');
 const head=git('rev-parse','HEAD');git('merge-base','--is-ancestor',MINIMUM_HEAD,head);
 const raw=readFileSync(input),rawMin=readFileSync(minimum);
 need(hash(raw)===HANDOFF_SHA&&hash(rawMin)===MINIMUM_SHA,'fixed input SHA');
 const h=JSON.parse(raw),m=JSON.parse(rawMin);
 need(h.schema==='phase5-observation-time-handoff-v1'&&m.schema==='phase5-f8-minimum-set-v1'&&m.head===MINIMUM_HEAD&&
   h.missionEligible===false&&m.missionEligible===false&&h.publicProposal===null&&m.publicProposal===null,'research scope');
 const result=run(h,m);
 need(hash(readFileSync(input))===HANDOFF_SHA&&hash(readFileSync(minimum))===MINIMUM_SHA&&git('rev-parse','HEAD')===head&&!git('status','--porcelain'),'input changed');
 writeFileSync(out,JSON.stringify({schema:'phase5-f8-public-history-replay-v1',head,inputSha256:{handoff:HANDOFF_SHA,minimum:MINIMUM_SHA},
   plan,environment:{node:process.version,platform:process.platform,arch:process.arch},...result,missionEligible:false,publicProposal:null,
   limitations:['fixed control histories, not counterfactual POI movement or actual alternate secret states',
   'one prior positive scenario per team chosen lexically before match generation, not held-out evaluation',
   'equal dummy scores; M3 offline replay; no true POI difficulty or provider evaluation',
   'POI plans suppressed; no positive live notification or proof of actual permission']},null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({matches:result.matches.length,innings:result.records.length,
   reachedSlots:result.records.reduce((n,r)=>n+(r.evidence?.length??0),0)}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main();
