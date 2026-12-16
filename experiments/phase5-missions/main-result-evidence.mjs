// #22 / D012 / D028 / D035: offline evidence-prefix adapter.
// "verified" is a supplied synthetic classification, not authentication.
// Do not mutate the D020 ledger or treat this as live responsibility judgment.
import {fixtureMainNotice} from './main-slot-notice-boundary.mjs';
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const id=x=>typeof x==='string'&&x.length>0;
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const statuses=['achieved','failed','expired','interrupted','invalid'];
const responsibilities=['player','non-player','undetermined'];

function visible(rows,inning,target,slot){
 return rows.filter(r=>r?.inning===inning&&r.target===target&&r.verified===true&&tick(r.receipt)&&r.receipt<=slot);
}
function outcomeValid(r,issueAt,deadline){
 if(!exact(r,['inning','target','id','status','cause','endedAt','resolvedAt','receipt','verified'])||
    !id(r.id)||!id(r.cause)||!statuses.includes(r.status)||
    ![r.endedAt,r.resolvedAt,r.receipt].every(tick)||
    r.endedAt<=issueAt||r.endedAt>deadline||r.endedAt>r.resolvedAt||r.resolvedAt>r.receipt)
   return false;
 return r.status==='failed'?r.endedAt===deadline:r.status!=='achieved'||r.endedAt<deadline;
}

// Internal classification only; not a public result payload.
export function resolveFixtureResult({inning,main,issueAt,slot,outcomes,attributions}){
 if(!id(inning)||!id(main?.id)||![main.deadline,issueAt,slot].every(tick)||
    main.deadline-issueAt<2||!Array.isArray(outcomes)||!Array.isArray(attributions))
   throw new TypeError('synthetic result prefix');
 const rows=visible(outcomes,inning,main.id,slot);
 if(!rows.length||rows.some(r=>!outcomeValid(r,issueAt,main.deadline)))return null;
 // Identical evidence retransmissions may differ only in receipt time.
 const signature=r=>JSON.stringify([r.id,r.status,r.cause,r.endedAt,r.resolvedAt]);
 if(new Set(rows.map(signature)).size!==1)return null;
 const outcome=rows[0];
 const linked=visible(attributions,inning,main.id,slot).filter(r=>r.outcomeId===outcome.id);
 const valid=r=>exact(r,['inning','target','outcomeId','responsibility','resolvedAt','receipt','verified'])&&
   responsibilities.includes(r.responsibility)&&tick(r.resolvedAt)&&
   r.resolvedAt>=outcome.resolvedAt&&r.resolvedAt<=r.receipt;
 const claims=new Set(linked.map(r=>r.responsibility));
 const responsibility=linked.length&&linked.every(valid)&&claims.size===1?[...claims][0]:'undetermined';
 return {status:outcome.status,responsibility};
}

export function projectFixtureEvidenceNotice({issued,clock,slot,events,publicStops,outcomes,attributions}){
 if(!Array.isArray(events)||!Array.isArray(outcomes)||!Array.isArray(attributions))
   throw new TypeError('synthetic evidence sources');
 // The caller's result events cannot bypass the separate evidence prefix.
 const continuity=events.filter(r=>r?.kind==='continuity');
 const base=fixtureMainNotice({issued,clock,slot,events:continuity,publicStops});
 if(base===null)return null;
 const resolved=resolveFixtureResult({inning:clock.inning,main:issued.publicIssue.main,
   issueAt:issued.publicIssue.at,slot,outcomes,attributions});
 if(resolved===null)return base;
 return fixtureMainNotice({issued,clock,slot,publicStops,events:[...continuity,{
   inning:clock.inning,kind:'result',target:issued.publicIssue.main.id,verified:true,
   receipt:slot,status:resolved.status,responsibility:resolved.responsibility,attributes:[]
 }]});
}
