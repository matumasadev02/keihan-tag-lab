// Research-only M1 visit template selector. Only consumes a result derived
// from publicly enumerated fixture roots and a separate generation seed.
// No real mission issuance, notification, obligation or achievement evidence.
const tick=x=>Number.isSafeInteger(x)&&x>=0;
export function selectPublicVisit({at,deadline,cap,slot,seed,candidateResult}){
 if(![at,deadline,cap,slot,seed].every(tick)||at>=deadline||deadline>=cap||seed>0xffffffff)
   throw new TypeError('generation fixture clock/seed');
 const r=candidateResult;
 if(!r||!['candidate-set','no-common-candidate','unknown','inconsistent-public-history','budget-exhausted'].includes(r.kind))
   throw new TypeError('candidate result');
 if(r.kind==='candidate-set'||r.kind==='no-common-candidate'||r.kind==='unknown'){
   if(!Array.isArray(r.candidates)||new Set(r.candidates).size!==r.candidates.length||
     r.candidates.some(s=>typeof s!=='string'||!s)||
     (r.kind==='candidate-set')!==Boolean(r.candidates.length))throw new TypeError('candidate set');
 }else if(!Array.isArray(r.roots)||r.roots.length)throw new TypeError('incomplete public enumeration');
 // Draw exactly once per scheduled slot, including empty/failed generation.
 // Keep internal failure categories distinct; do not publish them.
 const next=(Math.imul(seed,1664525)+1013904223)>>>0;
 if(r.kind!=='candidate-set')return {nextSeed:next,internalStatus:r.kind,publicOutput:{slot,at,proposal:null}};
 const targets=[...r.candidates].sort(),index=Math.floor(next/4294967296*targets.length);
 return {nextSeed:next,internalStatus:'proposed',publicOutput:{slot,at,proposal:{kind:'synthetic-visit',stationId:targets[index],deadline}}};
}
