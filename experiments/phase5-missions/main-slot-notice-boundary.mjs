// #22 research adapter: synthetic proposals only, never a live issuer.
// The caller supplies an already-authorized public schedule and evidence.
// No generator diagnostics, private state, or unverified POI can be promoted.
import {projectMainNotice} from '../../engine/phase4-baseline/main-notice.mjs';

const tick=x=>Number.isSafeInteger(x)&&x>=0;
const id=x=>typeof x==='string'&&x.length>0;
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));

export function fixtureMainSlot({schedule,publicOutput,clock,events,publicStops}){
 if(!exact(schedule,['slot','at','deadline'])||![schedule.slot,schedule.at,schedule.deadline,clock.s,clock.T,clock.hard].every(tick)||
    !clock.T||!tick(clock.s+clock.T)||!id(clock.inning)||schedule.at<clock.s||schedule.at>=schedule.deadline||
    schedule.deadline>=Math.min(clock.s+clock.T,clock.hard)||
    !exact(publicOutput,['slot','at','proposal'])||publicOutput.slot!==schedule.slot||publicOutput.at!==schedule.at||
    !Array.isArray(events)||!Array.isArray(publicStops))throw new TypeError('synthetic main slot');
 const p=publicOutput.proposal;
 let condition;
 if(p!==null){
   if(!id(p?.templateId)||p.deadline!==schedule.deadline)throw new TypeError('synthetic proposal');
   if(p.kind==='visit-any'&&exact(p,['templateId','kind','deadline','stationIds'])&&
      Array.isArray(p.stationIds)&&p.stationIds.length&&p.stationIds.every(id)&&new Set(p.stationIds).size===p.stationIds.length)
     condition={stationIds:[...p.stationIds].sort()};
   else if(p.kind==='attribute'&&exact(p,['templateId','kind','deadline','attribute'])&&id(p.attribute))
     condition={attribute:p.attribute};
   else throw new TypeError('synthetic proposal');
 }
 // The exact issue tick must have verified same-inning continuity.
 // A previously received continuity record is not sufficient.
 const at=schedule.at;
 const continuing=events.some(e=>e.inning===clock.inning&&e.verified===true&&e.kind==='continuity'&&
   e.through===at&&e.receipt===at);
 const stopped=publicStops.some(e=>e.tick<=at&&e.receipt<=at);
 const main=p!==null&&continuing&&!stopped?
   {id:'fixture-main-'+schedule.slot,kind:p.kind,condition,deadline:schedule.deadline}:null;
 return {publicIssue:{slot:schedule.slot,at,main},
   mainPlan:main?[{id:main.id,start:at,deadline:main.deadline}]:[]};
}

export function fixtureMainNotice({issued,clock,events,publicStops,slot}){
 if(!tick(slot))throw new TypeError('notice tick');
 if(issued.publicIssue.main===null)return null;
 // Reuse D035 projection; no new D028 attributes are approved here.
 return projectMainNotice({...clock,main:issued.publicIssue.main,approvedAttributes:[]},events,publicStops,slot);
}
