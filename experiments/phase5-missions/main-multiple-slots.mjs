// #22: offline multi-slot projection on a fixed synthetic clock.
// All candidate outputs and continuity/stop evidence are caller-authorized.
// Neither the schedule nor the projected rows authorize real issuance.
import {fixtureMainSlot,fixtureMainNotice} from './main-slot-notice-boundary.mjs';

const tick=x=>Number.isSafeInteger(x)&&x>=0;
const id=x=>typeof x==='string'&&x.length>0;
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));

export function fixedFixtureSchedule({clock,timing}){
 if(!clock||![clock.s,clock.T,clock.hard].every(tick)||!clock.T||
    !tick(clock.s+clock.T)||clock.hard<=clock.s||!id(clock.inning)||
    !Array.isArray(clock.hunters)||![1,2].includes(clock.hunters.length)||
    !clock.hunters.every(id)||new Set(clock.hunters).size!==clock.hunters.length||
    !exact(timing,['offset','period','duration'])||
    ![timing.offset,timing.period,timing.duration].every(tick)||
    timing.duration<2||timing.period<timing.duration||!tick(clock.s+timing.offset))
   throw new TypeError('synthetic schedule clock');
 const bound=Math.min(clock.s+clock.T,clock.hard);
 const slots=[];
 // Keep the stricter interior deadline of #574. Equality with the normal
 // cap is allowed in D026 generally, but excluded from this experiment.
 for(let at=clock.s+timing.offset;at<bound&&timing.duration<bound-at;){
   if(slots.length===256)throw new RangeError('fixture slot limit');
   slots.push({slot:slots.length,at,deadline:at+timing.duration});
   if(timing.period>=bound-at)break;
   at+=timing.period;
 }
 return slots;
}

export function projectFixtureSchedule({clock,timing,now,outputs,noticeTicks,events,publicStops}){
 const schedule=fixedFixtureSchedule({clock,timing});
 if(!tick(now)||now<clock.s||!Array.isArray(outputs)||!Array.isArray(noticeTicks)||
    !noticeTicks.every(t=>tick(t)&&t>=clock.s)||new Set(noticeTicks).size!==noticeTicks.length||
    !Array.isArray(events)||!Array.isArray(publicStops))throw new TypeError('synthetic schedule replay');
 const due=schedule.filter(s=>s.at<=now);
 if(outputs.length!==due.length)throw new TypeError('missing or future slot output');
 const bySlot=new Map();
 for(const output of outputs){
   if(!exact(output,['slot','at','proposal'])||!tick(output.slot)||bySlot.has(output.slot))
     throw new TypeError('duplicate or malformed slot output');
   bySlot.set(output.slot,output);
 }
 // Explicit null candidates retain their original fixed slot. A missing
 // output cannot be filled by a later proposal or a secret-state retry.
 const issued=due.map(s=>fixtureMainSlot({schedule:s,clock,publicOutput:bySlot.get(s.slot),events,publicStops}));
 const mainPlan=issued.flatMap(x=>x.mainPlan);
 const notices=[];
 for(const slot of [...noticeTicks].sort((a,b)=>a-b).filter(t=>t<=now)){
   for(const row of issued){
     const notice=fixtureMainNotice({issued:row,clock,events,publicStops,slot});
     if(notice!==null)notices.push(notice);
   }
 }
 // Slot projections are offline research records, not a delivery stream.
 // In particular a null slot after a stop is never a live notification.
 return {slotProjections:issued.map(x=>x.publicIssue),mainPlan,notices};
}
