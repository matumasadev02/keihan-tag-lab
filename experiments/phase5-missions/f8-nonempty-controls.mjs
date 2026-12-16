// Fixed nonempty PUBLIC FRAME controls, not generated match histories.
// A frame at the initial tick constrains the two-station public support.
// No physical POI is converted into a station-visit proposal.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,isAbsolute,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
import {profiles,settingsFor} from '../phase5-design/long-balance.mjs';
import {fixedTemplates} from './f8-public-history-replay.mjs';
import {convertRegionHistory} from './public-region-history.mjs';
import {compareModes,project} from './f8-common-catalogue.mjs';
import {fixtureMainSlot,fixtureMainNotice} from './main-slot-notice-boundary.mjs';

const HANDOFF='9598fe6c8b457fab75a6999f4d371f110d09631b5e02c8c0e8563e8a06664ae4';
const MINIMUM='ed92cf05f69374571ca6efeaa9fd9fbb290b2c6f557eb316a9754b942a2a2f5f';
const PRIOR_HEAD='a239d557c00dba73f9420f842bde69843adebbef';
const INITIAL=['kh_gion_shijo','kh_rokujizo'];
const hash=b=>createHash('sha256').update(b).digest('hex');
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
export const protocol=Object.freeze({schema:'phase5-f8-nonempty-controls-v1',teams:[2,3],seed:100054,
 initialStations:INITIAL,at:0,deadlines:[600,30],maxStates:10000,maxSets:10000,finalLocked:true});

export function framesFor(regions,station){
 const matches=Object.keys(regions).filter(k=>regions[k].includes(station));
 if(station!==null)need(matches.length===1,'fixed region partition');
 return [{inningId:'fixture-i1',frame:{slot:0,teamId:'A',region:station===null?null:matches[0],
   observedAt:station===null?null:0}}];
}
export function control({settings,teamCount,templates,station,deadline,budget=false}){
 const {board,regionConfig,clock}=settings,regions=regionConfig.regions;
 const frames=framesFor(regions,station);
 const history=convertRegionHistory({inningId:'fixture-i1',runner:'A',start:0,at:0,absolute:true,
   stations:[...board.competitionStations],regions,frames,maxStations:59});
 need(history.length===1,'one received frame');
 const common={board,start:0,at:0,cap:clock.T,deadline,initialStations:[...INITIAL],history,
   waitSeconds:clock.waitSeconds,maxStates:budget?1:protocol.maxStates,maxSets:protocol.maxSets};
 const input={common,templates,seed:protocol.seed,slot:0};
 const a=compareModes(project({publicInput:input,privateState:{fixture:'one'}}));
 const b=compareModes(project({publicInput:input,privateState:{fixture:'two'}}));
 need(isDeepStrictEqual(a,b),'projection boundary');
 const empty=compareModes({...input,templates:[]});
 need(empty.m1.internalSelectedId===null&&empty.m2.internalSelectedId===null,'empty control');
 const unknown=a.checked.find(x=>x.id==='fixture-unknown-only');
 need(unknown&&unknown.result.kind!=='feasible-under-assumptions','unknown control');
 const all=a.checked.find(x=>x.id==='fixture-all');
 need(all,'full catalogue required');
 const feasible=a.checked.filter(x=>x.result.kind==='feasible-under-assumptions');
 // For the long positive control, the old sufficient policy is available:
 // same initial support, same times, and only a public observation at t=0.
 // If it fails, preserve the report and mark expectation mismatch.
 const expectation=budget?'budget-exhausted':deadline===30?'negative':'positive';
 const minima=a.checked.filter(x=>x.id.startsWith('fixture-minimum-'));
 const matchesExpectation=budget?a.checked.every(x=>x.result.kind==='budget-exhausted')&&a.m2.internalSelectedId===null:
   deadline===30?a.checked.every(x=>['infeasible','no-time-qualified-candidate'].includes(x.result.kind))&&a.m2.internalSelectedId===null:
   a.checked.every(x=>['feasible-under-assumptions','infeasible','no-time-qualified-candidate'].includes(x.result.kind))&&
      all.result.kind==='feasible-under-assumptions'&&minima.length===3&&
      minima.every(x=>x.result.kind==='feasible-under-assumptions')&&a.m2.internalSelectedId!==null;
 const clockContext={inning:'fixture-i1',s:0,T:clock.T,hard:clock.T,
   hunters:teamCount===2?['B']:['B','C']};
 const events=[{inning:clockContext.inning,kind:'continuity',verified:true,through:0,receipt:0},
   {inning:clockContext.inning,kind:'continuity',verified:true,through:deadline,receipt:deadline}];
 const projection=[];
 for(const result of [a.m1,a.m2,...a.m3.map(x=>x.result),empty.m1,empty.m2,...empty.m3.map(x=>x.result)]){
   need(result.missionEligible===false&&result.publicOutput.proposal===null,'POI public guard');
   const issued=fixtureMainSlot({schedule:{slot:0,at:0,deadline},publicOutput:result.publicOutput,
     clock:clockContext,events,publicStops:[]});
   const notice=fixtureMainNotice({issued,clock:clockContext,events,publicStops:[],slot:deadline});
   need(issued.publicIssue.main===null&&issued.mainPlan.length===0&&notice===null,'POI issuance guard');
   projection.push({publicIssue:issued.publicIssue,notice});
 }
 return {teamCount,stationControl:station,deadline,budget,frames,history,expectation,matchesExpectation,
   pairedProjectionEqual:true,result:a,empty,projection,missionEligible:false,publicProposal:null};
}
export function run(handoff,minimum){
 const rows=[];
 for(const teamCount of protocol.teams){
   const {scenario,templates}=fixedTemplates(handoff,minimum,teamCount);
   const settings=settingsFor(profiles.find(p=>p.id==='reference'),'lookahead',teamCount);
   for(const station of [...INITIAL,null])for(const deadline of protocol.deadlines)
     rows.push({scenario,...control({settings,teamCount,templates,station,deadline})});
   rows.push({scenario,...control({settings,teamCount,templates,station:null,deadline:600,budget:true})});
 }
 need(rows.length===14,'fixed controls');
 return rows;
}
function main(){
 const [input,min,out]=process.argv.slice(2);
 need(process.argv.length===5&&[input,min,out].every(isAbsolute)&&[input,min].every(p=>realpathSync(p)===p)&&resolve(out)===out&&realpathSync(dirname(out))===dirname(out),'absolute paths');
 const repo=realpathSync(fileURLToPath(new URL('../../',import.meta.url)));
 need(!out.startsWith(repo+sep)&&out!==input&&out!==min,'separate output');
 const git=(...a)=>execFileSync('git',a,{cwd:repo,encoding:'utf8'}).trim();
 need(!git('status','--porcelain'),'clean checkout');
 const head=git('rev-parse','HEAD');git('merge-base','--is-ancestor',PRIOR_HEAD,head);
 const raw=readFileSync(input),rawMin=readFileSync(min);
 need(hash(raw)===HANDOFF&&hash(rawMin)===MINIMUM,'fixed input hash');
 const h=JSON.parse(raw),m=JSON.parse(rawMin);
 need(h.schema==='phase5-observation-time-handoff-v1'&&m.schema==='phase5-f8-minimum-set-v1'&&m.head===PRIOR_HEAD&&
   h.missionEligible===false&&m.missionEligible===false&&h.publicProposal===null&&m.publicProposal===null,'research scope');
 const rows=run(h,m);
 need(hash(readFileSync(input))===HANDOFF&&hash(readFileSync(min))===MINIMUM&&git('rev-parse','HEAD')===head&&!git('status','--porcelain'),'input changed');
 writeFileSync(out,JSON.stringify({schema:protocol.schema,head,protocol,inputSha256:{handoff:HANDOFF,minimum:MINIMUM},rows,
   missionEligible:false,publicProposal:null,limitations:['constructed received public frames at initial tick, not actual matches or later live history',
   'two-station initial support and fixed prior positive scenario are development controls',
   'paired private fixture fields are not actual distinct hidden states; equal dummy scores and offline M3 response',
   'continuity is constructed fixture evidence; all actual POI issue/notice projections suppressed']},null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({rows:rows.length,expected:rows.filter(r=>r.matchesExpectation).length,positive:rows.filter(r=>r.expectation==='positive'&&r.matchesExpectation).length}));
 if(rows.some(r=>!r.matchesExpectation))process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main();
