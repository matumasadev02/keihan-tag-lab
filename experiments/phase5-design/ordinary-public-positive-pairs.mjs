// Fixed finite development-only ordinary-public-prefix contrast.
// Do not select pairs by outcomes or execute a reserved seed.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {pathToFileURL} from 'node:url';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {alternateStarts,positionBeforeIssue} from './59-alternate-start-pairs.mjs';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const seed=100054;
export function startPairs(settings){
 const first=alternateStarts(settings);
 const region=s=>Object.keys(settings.regionConfig.regions).find(k=>settings.regionConfig.regions[k].includes(s));
 const eligible=s=>settings.board.competitionStations.includes(s)&&!settings.starts.hunters.includes(s)&&!first.includes(s);
 const links=settings.board.input.walks.filter(w=>eligible(w.fromStationId)&&eligible(w.toStationId)&&region(w.fromStationId)===region(w.toStationId))
   .sort((a,b)=>a.duration-b.duration||a.fromStationId.localeCompare(b.fromStationId)||a.toStationId.localeCompare(b.toStationId));
 if(links.length)return [first,[links[0].fromStationId,links[0].toStationId]];
 const second=Object.values(settings.regionConfig.regions).map(xs=>xs.filter(eligible).sort()).find(xs=>xs.length>=2);
 if(!second)throw Error('no second disjoint same-region pair');
 return [first,second.slice(0,2)];
}
export function compareOrdinary(a,b){
 if(!a||!b||a.inning!==b.inning||a.runner!==b.runner||a.start!==b.start||!same(a.hunters,b.hunters))return {status:'not-aligned'};
 const x=a.researchProposalTrace,y=b.researchProposalTrace;
 if(!x||!y||x.at!==y.at)return {status:'not-reached'};
 const at=a.start+x.at,p=a.regionNotices.filter(f=>f.slot<=at),q=b.regionNotices.filter(f=>f.slot<=at);
 if(!same(p,q))return {status:'different-public-prefix'};
 if(a.records.length||b.records.length)return {status:'claim-outside-scope'};
 const u=positionBeforeIssue(a,at),v=positionBeforeIssue(b,at);
 if(!u||!v)return {status:'missing-private-position'};
 // Same prefix/clock/stream in the same fixed scenario. This is an
 // assertion even for null observations, but null is not a positive control.
 if(!same(x,y))throw Error('same public input produced different generation trace');
 const observation=p.at(-1);
 const ordinary=observation?.slot===at&&typeof observation.region==='string'&&observation.observedAt===at;
 const distinct=['station','waiting'].includes(u.mode)&&['station','waiting'].includes(v.mode)&&
   typeof u.stationId==='string'&&typeof v.stationId==='string'&&u.stationId!==v.stationId;
 const status=!ordinary?'missing-observation':!distinct?'same-private-position':x.proposal?'distinct-observed-issued':'distinct-observed-null';
 return {status,at,publicPrefixHash:hash(p),privatePositionHashes:[hash(u),hash(v)],proposal:x.proposal,internalStatus:x.internalStatus,
   observation,noticeEquality:same(a.mainNotices,b.mainNotices)};
}
export function run(){
 const records=[];
 for(const teamCount of [2,3]){
   const g=planGroups().find(g=>g.profile==='reference'&&g.teamCount===teamCount&&g.seed===seed);
   const settings=settingsForCondition(g,{catalogueMode:'expanded',hunterMode:'baseline'});
   const pairs=startPairs(settings);
   for(const starts of pairs)for(const empty of [false,true]){
     // Normal region publications: never force a missing frame.
     const config={...settings,researchLoop:{...settings.researchLoop,initialStations:[...starts],
       ...(empty?{catalogueMode:'fixed',templates:[]}:{})}};
     if(config.regionConfig.missingOffsets?.length||config.regionConfig.unverifiedOffsets?.length)throw Error('ordinary observation only');
     const scenario={teamCount,seed,encounter:'denied',researchControls:g.controls};
     const arms=starts.map(runner=>createBoardMatch({...config,starts:{...settings.starts,runner}})(scenario));
     const [a,b]=arms;
     if(!same(a.manifest.sourceHashes,b.manifest.sourceHashes))throw Error('board mismatch');
     const rows=Array.from({length:teamCount},(_,j)=>a.result.kind==='normal'&&b.result.kind==='normal'?
       compareOrdinary(a.result.boardInnings[j],b.result.boardInnings[j]):{status:'not-compared'});
     if(empty&&arms.some(m=>m.result.innings.some(i=>i.main.length)||m.result.ledger.appliedEffects.length))throw Error('empty catalogue obligation');
     records.push({teamCount,starts,empty,controls:g.controls,sourceHashes:a.manifest.sourceHashes,rows});
   }
 }
 const counts={};
 for(const r of records)for(const row of r.rows)counts[row.status]=(counts[row.status]??0)+1;
 const positiveByTeam=Object.fromEntries([2,3].map(n=>[n,records.filter(r=>r.teamCount===n&&!r.empty)
   .flatMap(r=>r.rows).filter(row=>row.status==='distinct-observed-issued').length]));
 const negativeByTeam=Object.fromEntries([2,3].map(n=>[n,records.filter(r=>r.teamCount===n&&r.empty)
   .flatMap(r=>r.rows).filter(row=>row.status==='distinct-observed-null').length]));
 return {schema:'phase5-ordinary-public-positive-pairs-v1',seed,finalLocked:true,authorization:false,records,counts,positiveByTeam,negativeByTeam,
   scopeSatisfied:[2,3].every(n=>positiveByTeam[n]>0&&negativeByTeam[n]>0),
   limitations:['single development seed; two pairs selected before outcomes by existing board topology',
     'denied encounter; first mission slot only; different public prefixes are not compared',
     'later result notices may legitimately differ; no universal noninterference, network side-channel or POI authenticity proof'],
   adoption:'development-only'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(run()));
