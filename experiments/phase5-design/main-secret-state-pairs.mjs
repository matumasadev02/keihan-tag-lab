// Actual alternate synthetic engine histories, not ignored dummy fields.
// Compare only aligned public prefixes and generation streams; do not
// suppress legitimate notice differences caused by received outcome/stop.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {researchSettings} from './four-condition-match.mjs';
import {linked59Settings} from './linked-sub-59.mjs';

const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const seed=100054;
const trace=(i,slot)=>i.researchProposalTraces?.find(t=>t.slot===slot);
const prefix=(i,at)=>i.regionNotices.filter(f=>f.slot<=at);
const hidden=(i,at)=>i.events.filter(e=>e.team===i.runner&&(e.at<at||e.at===at&&e.kind==='complete'));
export function comparePublicSlot(a,b,slot){
 if(!a||!b||a.inning!==b.inning||a.runner!==b.runner||a.start!==b.start||
    !isDeepStrictEqual(a.hunters,b.hunters))return {slot,status:'not-aligned'};
 const x=trace(a,slot),y=trace(b,slot);
 if(!x||!y||x.at!==y.at)return {slot,status:'not-reached'};
 const at=a.start+x.at,p=prefix(a,at),q=prefix(b,at);
 if(!isDeepStrictEqual(p,q))return {slot,status:'different-public-prefix'};
 if(slot>0&&trace(a,slot-1)?.nextSeed!==trace(b,slot-1)?.nextSeed)
   return {slot,status:'different-generation-stream'};
 // Held claims are a separate permitted continuity gate. In this trial
 // encounter is denied, so no capture claim can enter either arm.
 if(a.records.length||b.records.length)return {slot,status:'claim-outside-scope'};
 const distinct=!isDeepStrictEqual(hidden(a,at),hidden(b,at));
 if(!isDeepStrictEqual(x,y))throw Error('same public input produced different generation trace');
 return {slot,status:distinct?'distinct-private-history':'same-private-history',
   at,publicPrefixHash:hash(p),privateHistoryHashes:[hash(hidden(a,at)),hash(hidden(b,at))],
   proposal:x.proposal,internalStatus:x.internalStatus,streamEqual:true};
}
export function smallPair(empty=false){
 const base=researchSettings();
 const settings={...base,board:{...base.board,input:{...base.board.input,walks:[]}},
   regionConfig:{...base.regionConfig,publicationOffsets:[1,4,7,10]},
   researchLoop:{...base.researchLoop,missionMode:'M2a',issueOffset:1,deadlineOffset:4,noticeOffset:4,
     multiSlotOffsets:[1,4],initialStations:['a','b'],templates:empty?[]:[{id:'ab',kind:'visit-any',stationIds:['a','b']}]}};
 const scenario={teamCount:2,seed,encounter:'denied'};
 const a=createBoardMatch({...settings,starts:{...settings.starts,runner:'a'}})(scenario).result;
 const b=createBoardMatch({...settings,starts:{...settings.starts,runner:'b'}})(scenario).result;
 if(a.kind!=='normal'||b.kind!=='normal')throw Error('small pair incomplete');
 const rows=a.boardInnings.flatMap((i,j)=>[0,1].map(slot=>comparePublicSlot(i,b.boardInnings[j],slot)));
 if(rows.length!==4||rows.some(r=>r.status!=='distinct-private-history'))throw Error('small pair did not exercise distinct private histories');
 if(empty&&rows.some(r=>r.proposal!==null))throw Error('empty slot issued');
 if(!empty&&rows.some(r=>r.proposal===null))throw Error('positive control did not issue');
 if(!isDeepStrictEqual(a.boardInnings.map(i=>i.mainNotices),b.boardInnings.map(i=>i.mainNotices)))
   throw Error('small paired public notices differ');
 if(empty&&[a,b].some(r=>r.innings.some(i=>i.main.length)||r.ledger.appliedEffects.length))throw Error('empty slot obligation');
 return {empty,rows,noticeEquality:true};
}
export function run(){
 const small=[smallPair(false),smallPair(true)],large=[];
 for(const teamCount of [2,3]){
   const scenario={teamCount,seed,encounter:'denied'};
   const a=createBoardMatch(linked59Settings(teamCount,false))(scenario);
   const b=createBoardMatch(linked59Settings(teamCount,true))(scenario);
   if(!isDeepStrictEqual(a.manifest.sourceHashes,b.manifest.sourceHashes))throw Error('board mismatch');
   const rows=Array.from({length:teamCount},(_,j)=>[0,1].map(slot=>
     a.result.kind==='normal'&&b.result.kind==='normal'?comparePublicSlot(a.result.boardInnings[j],b.result.boardInnings[j],slot):
       {slot,status:'not-compared'})).flat();
   large.push({teamCount,rows});
 }
 return {schema:'phase5-main-secret-state-pairs-v1',seed,finalLocked:true,small,large,
   limitations:['station mission candidate generation only; actual authorized result differences may affect notices',
   'synthetic alternate starts with identical public initial support; 59-station arms may lack aligned distinct histories',
   'no network latency, runtime side-channel or real POI authorization'],adoption:'development-only'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(run()));
