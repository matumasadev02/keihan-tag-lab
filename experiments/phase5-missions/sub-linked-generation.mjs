// #22: synchronous offline linked-sub request and offer fixture.
// The caller supplies classified parent activity and candidate feasibility.
// D020 remains the authority for later lifecycle; this is not live admission.
import {subStep} from '../../engine/phase4-baseline/sub-admission.mjs';
import {offerIndependentFixture} from './sub-candidate-gate.mjs';
const id=x=>typeof x==='string'&&x.length>0;
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));

export function generateLinkedFixture(previous,{at,cap,generation,seed,parent,activity,candidates}){
 if(!id(previous?.inning)||!id(previous.runner)||!tick(at)||!tick(cap)||at>=cap||
    !tick(at+1)||!tick(seed)||seed>0xffffffff||!id(generation)||
    !exact(parent,['inning','id','start','deadline'])||!id(parent.inning)||!id(parent.id)||
    ![parent.start,parent.deadline].every(tick)||parent.deadline-parent.start<2||
    !exact(activity,['request','offer'])||typeof activity.request!=='boolean'||typeof activity.offer!=='boolean')
   throw new TypeError('linked sub fixture');
 const no=(reason,rows=[])=>({kind:reason,rows,privateOffer:null,nextSeed:seed,publicOutput:null,authorization:false});
 if(parent.inning!==previous.inning||!activity.request||at<=parent.start||at>=parent.deadline)
   return no('parent-unavailable');
 const bound=Math.min(cap,parent.deadline);
 // Conservative research policy: the whole earliest challenge fits before
 // the parent deadline; ending for any parent result is a fixture choice.
 const request=subStep(previous,{at,cap:bound,feasible:true,
   command:{kind:'request',generation,actor:previous.runner}});
 if(!request.accepted)return no(request.reason);
 const row={...request.state.rows.at(-1),parent:parent.id,
   onParentEnd:['achieved','failed','expired','interrupted','invalid']};
 if(!activity.offer)return no('parent-ended-or-unconfirmed',[row]);
 // Reuse the reviewed all-or-nothing candidate gate and exactly one draw.
 const step=offerIndependentFixture(request.state,{at:at+1,cap:bound,generation,seed,
   category:'independent',candidates});
 if(!step.accepted)return no(step.reason,[row]);
 return {kind:step.offered?'offered':'generation-failed',rows:[row,step.state.rows.at(-1)],
   privateOffer:step.offered?{inning:parent.inning,generation,parent:parent.id,
     selectedId:step.selectedId,offeredAt:at+1}:null,
   nextSeed:step.nextSeed,publicOutput:null,authorization:false};
}
