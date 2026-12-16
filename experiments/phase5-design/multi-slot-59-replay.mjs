// Offline 59-station fixed-history replay, not a counterfactual match.
// No new movement policies, result evidence or live issuance.
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {profiles,settingsFor} from './long-balance.mjs';
import {fixedFixtureSchedule,projectFixtureSchedule} from '../phase5-missions/main-multiple-slots.mjs';
import {proposeVerifiedVisit} from '../phase5-missions/verified-m2-pipeline.mjs';

const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const seed=100054; // Previously used development seed, never a reserved final seed.
export const plan=Object.freeze({schema:'phase5-59-multi-slot-replay-v1',finalLocked:true,
 seed,profile:'reference',teams:[2,3],timing:{offset:1,period:600,duration:600},
 encounter:'denied',catalogue:'fixed',method:'M2a'});

export function replayFixture59History({settings,inning,runner,hunters,start,terminal,frames},
 generate=proposeVerifiedVisit){
 const c=settings.researchLoop,board=settings.board,T=settings.clock.T,cap=start+T;
 if(board.input.stations.length!==59||board.competitionStations.length!==59||
    !tick(start)||!tick(terminal)||!tick(cap)||terminal<=start||terminal>cap||
    !Array.isArray(frames)||!Array.isArray(hunters)||![1,2].includes(hunters.length)||
    typeof inning!=='string'||!inning||typeof runner!=='string'||!runner||hunters.includes(runner))
   throw new TypeError('59-station replay scope');
 const clock={inning,s:start,T,hard:cap,hunters};
 const schedule=fixedFixtureSchedule({clock,timing:plan.timing});
 const noticeTicks=schedule.map(s=>s.deadline);
 // This is an explicit offline oracle derived from the control terminal.
 // It is NOT evidence of actual contemporaneous receipt or continuity.
 const evidenceTicks=[...new Set([...schedule.map(s=>s.at),...noticeTicks])].sort((a,b)=>a-b);
 const events=evidenceTicks.filter(t=>t<terminal).map(t=>({inning,kind:'continuity',verified:true,through:t,receipt:t}));
 const publicStops=[{tick:terminal,receipt:terminal}];
 let nextSeed=seed;
 const internal=[],outputs=[];
 for(const s of schedule){
   if(s.at>=terminal){
     outputs.push({slot:s.slot,at:s.at,proposal:null});
     internal.push({slot:s.slot,status:'not-reached',nextSeed});
     continue;
   }
   const authorizedFrames=frames.filter(f=>f.slot<=s.at).map(frame=>({inningId:inning,frame}));
   const input={board,at:s.at,start,deadline:s.deadline,cap,slot:s.slot,seed:nextSeed,
     method:plan.method,weights:c.weights,targetDifficulty:c.targetDifficulty,
     initialStations:c.initialStations,inningId:inning,runner,regions:settings.regionConfig.regions,
     frames:authorizedFrames,pois:[],templates:c.templates,waitSeconds:settings.clock.waitSeconds,
     maxStations:59,strictInterior:true,eventMode:true,longVisitMode:true,optimize:true,
     maxStates:c.maxStates,maxSets:c.maxSets,maxMetricNodes:50000,maxTotalNodes:10000,maxTotalSets:10000};
   const result=generate(input);
   if(!tick(result.nextSeed)||result.nextSeed>0xffffffff)throw Error('invalid generation seed');
   nextSeed=result.nextSeed;
   outputs.push(result.publicOutput);
   internal.push({slot:s.slot,status:result.internalStatus,nextSeed,publicHistoryHash:hash(authorizedFrames)});
 }
 const projection=projectFixtureSchedule({clock,timing:plan.timing,now:cap,outputs,noticeTicks,events,publicStops});
 if(projection.notices.some(n=>n.status!=='pending'||n.attributes.length!==0||n.tick>=terminal))
   throw Error('unexpected offline result publication');
 return {inning,start,terminal,schedule,projection,internal,authorization:false};
}

export function run59MultiSlotReplay(){
 const matches=[],records=[];
 for(const teamCount of plan.teams){
   const settings=settingsFor(profiles.find(p=>p.id===plan.profile),'lookahead',teamCount);
   // Keep the existing single-slot control and movement behavior intact.
   Object.assign(settings.researchLoop,{missionMode:'fixed',hunterMode:'baseline',runnerMode:'baseline'});
   settings.regionConfig.publicationOffsets=[1,300,601,900,1200,1500];
   const control=createBoardMatch(settings)({teamCount,seed,encounter:plan.encounter});
   const result=control.result;
   const normal=result.kind==='normal'&&!result.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
   matches.push({teamCount,kind:result.kind,reason:result.reason,normal,sourceHashes:control.manifest.sourceHashes});
   for(let j=0;j<teamCount;j++){
     const i=result.boardInnings[j];
     const settled=i?result.innings.find(x=>x.inning===i.inning):null;
     if(!normal||!settled){records.push({teamCount,inning:i?.inning??('i'+(j+1)),status:'not-compared'});continue;}
     const replay=replayFixture59History({settings,inning:i.inning,runner:i.runner,hunters:i.hunters,
       start:i.start,terminal:settled.terminal,frames:i.regionNotices});
     records.push({teamCount,status:'compared',...replay});
   }
   if(normal&&result.boardInnings.length!==teamCount)throw Error('unexpected complete rotation');
 }
 if(records.length!==plan.teams.reduce((a,b)=>a+b,0))throw Error('missing planned inning');
 return {schema:plan.schema,plan,planHash:hash(plan),environment:{node:process.version,platform:process.platform,arch:process.arch},
   matches,records,adoption:'fixed-history-replay-only'};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 console.log(JSON.stringify(run59MultiSlotReplay()));
