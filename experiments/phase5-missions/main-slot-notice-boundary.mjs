// #22 research adapter: synthetic proposals only, never a live issuer.
// The caller supplies an already-authorized public schedule and evidence.
// No generator diagnostics, private state, or unverified POI can be promoted.
import {projectMainNotice} from '../../engine/phase4-baseline/main-notice.mjs';

const tick=x=>Number.isSafeInteger(x)&&x>=0;
const id=x=>typeof x==='string'&&x.length>0;
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const validIds=x=>Array.isArray(x)&&x.length>0&&x.every(id)&&new Set(x).size===x.length;

function clockContext(clock){
 if(!clock||![clock.s,clock.T,clock.hard].every(tick)||!clock.T||
    !tick(clock.s+clock.T)||clock.hard<=clock.s||!id(clock.inning)||
    !validIds(clock.hunters)||![1,2].includes(clock.hunters.length))throw new TypeError('synthetic clock');
 return {inning:clock.inning,s:clock.s,T:clock.T,hard:clock.hard,hunters:[...clock.hunters]};
}
function validateSchedule(schedule,clock){
 if(!exact(schedule,['slot','at','deadline'])||![schedule.slot,schedule.at,schedule.deadline].every(tick)||
    schedule.at<clock.s||schedule.deadline-schedule.at<2||
    schedule.deadline>=Math.min(clock.s+clock.T,clock.hard))throw new TypeError('synthetic main slot');
}
function conditionFor(p){
 if(p.kind==='visit-any'&&exact(p,['kind','stationIds'])&&validIds(p.stationIds))
   return {stationIds:[...p.stationIds].sort()};
 if(p.kind==='attribute'&&exact(p,['kind','attribute'])&&id(p.attribute))
   return {attribute:p.attribute};
 throw new TypeError('synthetic condition');
}
function validateEvidence(events,publicStops){
 if(!Array.isArray(events)||!Array.isArray(publicStops))throw new TypeError('synthetic evidence');
}
export function fixtureMainSlot({schedule,publicOutput,clock,events,publicStops}){
 const context=clockContext(clock);
 validateSchedule(schedule,context);
 validateEvidence(events,publicStops);
 if(!exact(publicOutput,['slot','at','proposal'])||publicOutput.slot!==schedule.slot||
    publicOutput.at!==schedule.at)throw new TypeError('synthetic public output');
 const p=publicOutput.proposal;
 let condition;
 if(p!==null){
   if(!id(p?.templateId)||p.deadline!==schedule.deadline)throw new TypeError('synthetic proposal');
   const {templateId,deadline,...rest}=p;
   condition=conditionFor(rest);
 }
 // D020 requires at least one interior achievement tick; generation callers
 // must additionally prove feasibility with strictInterior, not just this bound.
 // The exact issue tick must have verified same-inning continuity.
 const at=schedule.at;
 const continuing=events.some(e=>e.inning===context.inning&&e.verified===true&&e.kind==='continuity'&&
   e.through===at&&e.receipt===at);
 const stopped=publicStops.some(e=>e.tick<=at&&e.receipt<=at);
 const main=p!==null&&continuing&&!stopped?
   {id:'fixture-main-'+schedule.slot,kind:p.kind,condition,deadline:schedule.deadline}:null;
 // Context is internal only. Never include it in the public projection.
 return {context,publicIssue:{slot:schedule.slot,at,main},
   mainPlan:main?[{id:main.id,start:at,deadline:main.deadline}]:[]};
}

export function fixtureMainNotice({issued,clock,events,publicStops,slot}){
 const context=clockContext(clock);
 validateEvidence(events,publicStops);
 if(!tick(slot)||!exact(issued,['context','publicIssue','mainPlan'])||
    !exact(issued.context,['inning','s','T','hard','hunters'])||
    ['inning','s','T','hard'].some(k=>issued.context[k]!==context[k])||
    !validIds(issued.context.hunters)||issued.context.hunters.length!==context.hunters.length||
    context.hunters.some(h=>!issued.context.hunters.includes(h))||
    !exact(issued.publicIssue,['slot','at','main'])||!Array.isArray(issued.mainPlan))
   throw new TypeError('synthetic notice context');
 const {slot:issueSlot,at,main}=issued.publicIssue;
 if(!tick(issueSlot)||!tick(at)||at<context.s||at>=Math.min(context.s+context.T,context.hard))
   throw new TypeError('synthetic notice issue');
 if(main===null){
   if(issued.mainPlan.length!==0)throw new TypeError('synthetic empty plan');
   return null;
 }
 if(!exact(main,['id','kind','condition','deadline'])||main.id!=='fixture-main-'+issueSlot||
    !exact(main.condition,main.kind==='visit-any'?['stationIds']:['attribute']))
   throw new TypeError('synthetic notice main');
 conditionFor({kind:main.kind,...main.condition});
 validateSchedule({slot:issueSlot,at,deadline:main.deadline},context);
 const row=issued.mainPlan[0];
 if(issued.mainPlan.length!==1||!exact(row,['id','start','deadline'])||
    row.id!==main.id||row.start!==at||row.deadline!==main.deadline)throw new TypeError('synthetic notice plan');
 // Reuse D035 projection; no new D028 attributes are approved here.
 return projectMainNotice({...context,main,approvedAttributes:[]},events,publicStops,slot);
}
