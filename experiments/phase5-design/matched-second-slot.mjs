// Development-only matched intervention: no first mission vs two-slot loop.
// Replay the identical second-slot generator on each received public prefix.
// This is not final evaluation or a broad causal estimate.
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {validateResearchLoop,researchProposal} from '../../engine/phase4-baseline/research-loop.mjs';
import {profiles,settingsFor} from './long-balance.mjs';

const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const protocol={schema:'phase5-matched-second-slot-v1',seed:100054,teams:[2,3],
 profile:'reference',encounter:'denied',slots:[1,601],finalLocked:true};
const normal=r=>r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');

export function alignedPrefix(row,{inning,runner,hunters,start,at}){
 if(!row||row.inning!==inning||row.runner!==runner||row.start!==start||
    JSON.stringify(row.hunters)!==JSON.stringify(hunters)||!Array.isArray(row.regionNotices)||
    !row.events?.length||row.events.at(-1).at<=at)return null;
 return row.regionNotices.filter(f=>f.slot<=at).map(f=>structuredClone(f));
}
export function compareSecondSlot({settings,control,treated,teamCount},generate=researchProposal){
 const r=treated.result,c=control.result,rows=[];
 const research=validateResearchLoop({...settings,mainMission:null,mainNoticeOffsets:null});
 const shift=protocol.slots[1]-protocol.slots[0],cfg=research.config;
 const second={...research,config:{...cfg,issueOffset:cfg.issueOffset+shift,
   deadlineOffset:cfg.deadlineOffset+shift,noticeOffset:cfg.noticeOffset+shift}};
 for(let j=0;j<teamCount;j++){
   const i=r.boardInnings[j],base=c.boardInnings[j],index=j+1;
   if(!normal(r)||!normal(c)||!i){rows.push({index,status:'not-compared'});continue;}
   const at=i.start+protocol.slots[1],scope={inning:i.inning,runner:i.runner,hunters:i.hunters,start:i.start,at};
   const a=alignedPrefix(base,scope),b=alignedPrefix(i,scope);
   const first=i.researchProposalTraces?.find(t=>t.slot===0);
   const actual=i.researchProposalTraces?.find(t=>t.slot===1);
   if(!a||!b||!first||!actual){rows.push({index,status:'not-aligned'});continue;}
   // The nextSeed from the actual first generation is used in both arms,
   // not each arm's movement RNG. No actual position or sub state enters.
   const input={research:second,inning:i.inning,runner:i.runner,start:i.start,at,
     seed:protocol.seed,slotIndex:1,slotSeed:first.nextSeed,continuityConfirmed:true};
   const baseline=generate({...input,frames:a}),replayed=generate({...input,frames:b});
   const {slot,...expected}=actual;
   if(JSON.stringify(replayed)!==JSON.stringify(expected))throw Error('treated trace mismatch');
   rows.push({index,inning:i.inning,status:'compared',firstProposed:first.proposal!==null,
     controlPrefixHash:hash(a),treatedPrefixHash:hash(b),samePrefix:hash(a)===hash(b),
     control:{status:baseline.internalStatus,proposal:baseline.proposal},
     treated:{status:replayed.internalStatus,proposal:replayed.proposal},replayMatches:true});
 }
 return rows;
}

export function run(){
 const records=[];
 for(const teamCount of protocol.teams){
   const settings=settingsFor(profiles.find(p=>p.id===protocol.profile),'lookahead',teamCount);
   settings.regionConfig.publicationOffsets=[1,300,601,900,1200,1500];
   Object.assign(settings.researchLoop,{missionMode:'M2a',hunterMode:'baseline',multiSlotOffsets:[...protocol.slots]});
   const scenario={teamCount,seed:protocol.seed,encounter:protocol.encounter};
   const control=createBoardMatch({...settings,researchLoop:null})(scenario);
   const treated=createBoardMatch(settings)(scenario);
   if(hash(control.manifest.sourceHashes)!==hash(treated.manifest.sourceHashes))throw Error('board mismatch');
   const rows=compareSecondSlot({settings,control,treated,teamCount});
   records.push({teamCount,controlKind:control.result.kind,treatedKind:treated.result.kind,rows});
 }
 return {schema:protocol.schema,protocol,protocolHash:hash(protocol),records,
   environment:{node:process.version,platform:process.platform,arch:process.arch},adoption:'development-only'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(run()));
