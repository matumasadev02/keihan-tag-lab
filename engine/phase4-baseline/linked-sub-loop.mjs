// Opt-in synthetic board fixture, not live sub admission.
// The private objective is a visit at the station where the offer is made.
// Wait is always a legal board action at a decision-ready station; only
// the earliest interior attempt is verified here, not safety against hunters.
import {initialSub,subStep} from './sub-admission.mjs';
import {offerIndependentFixture} from '../../experiments/phase5-missions/sub-candidate-gate.mjs';
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const stationary=p=>['station','waiting','transfer'].includes(p?.mode);
const parentEnds=['achieved','failed','expired','interrupted','invalid'];

export function initialLinkedSub({inning,runner,seed}){
 if(!tick(seed)||seed>0xffffffff)throw new TypeError('linked sub seed');
 return {state:initialSub({inning,runner,waitSeconds:6}),seed:(seed^0xded02b19)>>>0,
   parentId:null,offer:null,requestedParents:[],privateOffers:[]};
}

export function linkedSubTick(previous,{at,cap,parent,blocked,position,canWait,verified}){
 if(!tick(at)||!tick(cap)||at>=cap||at<previous.state.now||
    ![blocked,canWait,verified].every(x=>typeof x==='boolean'))throw new TypeError('linked sub tick');
 const s=structuredClone(previous);
 const live=parent&&parent.start<at&&at<parent.deadline;
 // D020 closes a linked generation when its parent ends. The local slot
 // is cleared without an extra effect or an invented non-player waiver.
 if(s.state.slot&&(!live||parent.id!==s.parentId||s.state.slot.deadline<=at)){
   s.state.slot=null;s.parentId=null;s.offer=null;
 }
 if(!live||blocked){s.state.now=at;return s;}
 const bound=Math.min(cap,parent.deadline),slot=s.state.slot;
 const run=(command,feasible=false)=>subStep(s.state,{at,cap:bound,command,position,feasible});
 if(!slot){
   if(!s.requestedParents.includes(parent.id)&&canWait&&at+4<bound){
     const generation='linked-'+parent.id;
     const result=run({kind:'request',generation,actor:s.state.runner},true);
     s.state=result.state;
     if(result.accepted){
       s.parentId=parent.id;s.requestedParents.push(parent.id);
       Object.assign(s.state.rows.at(-1),{parent:parent.id,onParentEnd:[...parentEnds]});
     }
   }else s.state.now=at;
   return s;
 }
 if(slot.phaseAt>=at){s.state.now=at;return s;}
 const generation=slot.generation;
 if(slot.phase==='generating'){
   const eligible=canWait&&stationary(position)&&typeof position.stationId==='string';
   const result=offerIndependentFixture(s.state,{at,cap:bound,generation,seed:s.seed,category:'independent',
     candidates:eligible?[{id:position.stationId,firstAttemptVerified:true}]:[]});
   s.state=result.state;s.seed=result.nextSeed;
   if(result.offered){
     s.offer={generation,parent:s.parentId,stationId:result.selectedId,offeredAt:at};
     s.privateOffers.push({...s.offer});
   }
   if(!s.state.slot){s.parentId=null;s.offer=null;}
   return s;
 }
 const same=stationary(position)&&position.stationId===s.offer?.stationId;
 let command=null;
 if(slot.phase==='presented')command={kind:same?'accept':'reject',generation,actor:s.state.runner};
 if(slot.phase==='active'&&same&&verified)command={kind:'sub-achieve',generation,actor:s.state.runner,verified:true};
 const result=run(command);
 s.state=result.state;
 if(!s.state.slot){s.parentId=null;s.offer=null;}
 return s;
}
// At offer tick t, acceptance at t+1 and first interior attempt at t+2
// can both stay in a currently committed wait. Equality is safe: the
// scheduler completes that wait at t+2 before testing station presence.
export function linkedCommittedWait(position,at){
 return tick(at)&&tick(at+2)&&position?.mode==='waiting'&&tick(position.until)&&position.until>=at+2;
}

export function linkedWaitStation(s){
 return s?.state.slot&&['presented','active'].includes(s.state.slot.phase)?s.offer?.stationId??null:null;
}
