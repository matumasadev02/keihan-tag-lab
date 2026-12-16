// #22 / D009 / D022: offline independent-sub candidate gate.
// The supplied catalogue and first-attempt classification are fixture inputs.
// No actual feasibility, proof of achievement, live authorization or public data.
import {subStep} from '../../engine/phase4-baseline/sub-admission.mjs';
import {selectScoredFixture} from './m2-selector.mjs';
const id=x=>typeof x==='string'&&x.length>0;
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));

export function offerIndependentFixture(previous,{at,cap,generation,seed,category,candidates,blocked=false}){
 if(category!=='independent'||!id(generation)||!tick(seed)||seed>0xffffffff||
    !tick(at)||!tick(cap)||typeof blocked!=='boolean'||!Array.isArray(candidates)||candidates.length>64||
    !candidates.every(c=>exact(c,['id','firstAttemptVerified'])&&id(c.id)&&typeof c.firstAttemptVerified==='boolean')||
    new Set(candidates.map(c=>c.id)).size!==candidates.length)throw new TypeError('sub fixture catalogue');
 // The underlying fixture offers for 2 ticks, accepts on the next tick,
 // then allows a 3-tick challenge. A catalogue is all-or-nothing.
 const fits=Number.isSafeInteger(at+4)&&at+4<=cap;
 const qualified=candidates.length>0&&fits&&candidates.every(c=>c.firstAttemptVerified);
 const stepped=subStep(previous,{at,cap,blocked,
   command:{kind:qualified?'offer':'generation-failed',generation,actor:'S'}});
 // No draw, offer or new wait on generation failure or rejected operation.
 if(!stepped.accepted||!qualified)return {...stepped,nextSeed:seed,selectedId:null,
   offered:false,publicOutput:null};
 const draw=selectScoredFixture({method:'M1',seed,weights:[1],
   candidates:candidates.map(c=>({id:c.id,scores:[0]}))});
 return {...stepped,nextSeed:draw.nextSeed,selectedId:draw.selectedId,offered:true,publicOutput:null};
}
