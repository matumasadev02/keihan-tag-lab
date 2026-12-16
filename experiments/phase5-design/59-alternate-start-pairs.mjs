// Development-only positive control for actual distinct private states.
// Both arms have the same public initial support and missing first observation.
// This does not demonstrate invariance for every ordinary observed history.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {linked59Settings} from './linked-sub-59.mjs';
const seed=100054,hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export function alternateStarts(settings){
 const a=settings.starts.runner;
 const group=Object.values(settings.regionConfig.regions).find(g=>g.includes(a));
 const candidates=group?.filter(s=>s!==a&&!settings.starts.hunters.includes(s)).sort()??[];
 const walk=settings.board.input.walks.filter(w=>w.fromStationId===a&&candidates.includes(w.toStationId))
   .sort((x,y)=>x.duration-y.duration||x.toStationId.localeCompare(y.toStationId));
 const b=walk[0]?.toStationId??candidates[0];
 if(!b)throw Error('no same-region alternate start');
 return [a,b];
}
export function positionBeforeIssue(i,at){
 // Complete events are processed before issuance; same-tick action is after.
 const e=i.events.filter(e=>e.team===i.runner&&e.position&&
   (e.at<at||e.at===at&&e.kind==='complete')).at(-1);
 return e?.position??null;
}
export function compareAlternateSlot(a,b,slot){
 if(!a||!b||a.inning!==b.inning||a.runner!==b.runner||a.start!==b.start||
    !isDeepStrictEqual(a.hunters,b.hunters))return {slot,status:'not-aligned'};
 const x=a.researchProposalTraces?.find(t=>t.slot===slot),y=b.researchProposalTraces?.find(t=>t.slot===slot);
 if(!x||!y||x.at!==y.at)return {slot,status:'not-reached'};
 const at=a.start+x.at,p=a.regionNotices.filter(f=>f.slot<=at),q=b.regionNotices.filter(f=>f.slot<=at);
 if(!isDeepStrictEqual(p,q))return {slot,status:'different-public-prefix'};
 if(slot>0&&a.researchProposalTraces.find(t=>t.slot===slot-1)?.nextSeed!==
    b.researchProposalTraces.find(t=>t.slot===slot-1)?.nextSeed)return {slot,status:'different-generation-stream'};
 if([a,b].some(i=>i.records.some(r=>r.occurredAt<=at)))return {slot,status:'claim-outside-scope'};
 const u=positionBeforeIssue(a,at),v=positionBeforeIssue(b,at);
 if(!u||!v)return {slot,status:'missing-private-position'};
 if(!isDeepStrictEqual(x,y))throw Error('same public input produced different generation trace');
 return {slot,status:isDeepStrictEqual(u,v)?'same-private-position':'distinct-private-position',
   at,publicPrefixHash:hash(p),privatePositionHashes:[hash(u),hash(v)],
   proposal:x.proposal,internalStatus:x.internalStatus};
}
export function run(){
 const records=[];
 for(const teamCount of [2,3])for(const empty of [false,true]){
   const settings=linked59Settings(teamCount,false),starts=alternateStarts(settings);
   // Explicit common missing-public-observation control, not a claim of
   // ordinary observation equality. Later publications remain unchanged.
   settings.regionConfig.missingOffsets=[1];
   settings.researchLoop.initialStations=[...starts];
   settings.researchLoop.templates=empty?[]:[{id:'alternate-pair',kind:'visit-any',stationIds:[...starts]}];
   const scenario={teamCount,seed,encounter:'denied'};
   const [a,b]=starts.map(runner=>createBoardMatch({...settings,starts:{...settings.starts,runner}})(scenario));
   if(!isDeepStrictEqual(a.manifest.sourceHashes,b.manifest.sourceHashes))throw Error('board mismatch');
   const rows=Array.from({length:teamCount},(_,j)=>[0,1].map(slot=>
     a.result.kind==='normal'&&b.result.kind==='normal'?compareAlternateSlot(a.result.boardInnings[j],b.result.boardInnings[j],slot):
       {slot,status:'not-compared'})).flat();
   const first=rows.filter(r=>r.slot===0);
   if(first.some(r=>r.status!=='distinct-private-position'))throw Error('first-slot private-position contrast not established');
   if(empty&&rows.some(r=>r.proposal))throw Error('empty catalogue issued');
   if(empty&&[a,b].some(m=>m.result.innings.some(i=>i.main.length)||m.result.ledger.appliedEffects.length))
     throw Error('empty catalogue obligation');
   records.push({teamCount,empty,starts,sourceHashes:a.manifest.sourceHashes,rows,
     noticesEqual:isDeepStrictEqual(a.result.boardInnings.map(i=>i.mainNotices),b.result.boardInnings.map(i=>i.mainNotices))});
 }
 return {schema:'phase5-59-alternate-start-pairs-v1',seed,finalLocked:true,records,
   limitations:['first observation explicitly missing in both arms','later frames may differ and are not forced equal',
     'no proof of ordinary observed-history or network side-channel invariance','nonempty catalogue may still be infeasible'],
   adoption:'development-only'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(run()));
