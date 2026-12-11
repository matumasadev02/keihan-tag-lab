import {selectScoredFixture} from './m2-selector.mjs';
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const scale=(n,d)=>Number((1000n*BigInt(n)+BigInt(d)/2n)/BigInt(d));
export function scoreFixtureCandidates({stateIds,candidates,window,targetDifficulty}){
 if(!Array.isArray(stateIds)||!stateIds.length||stateIds.some(x=>typeof x!=='string'||!x)||new Set(stateIds).size!==stateIds.length||
 !Array.isArray(candidates)||!tick(window)||!window||!tick(targetDifficulty)||targetDifficulty>1000)throw new TypeError('score fixture');
 const ids=[...stateIds].sort(),seen=new Set();
 return candidates.map(c=>{
   if(typeof c?.id!=='string'||!c.id||seen.has(c.id)||!Array.isArray(c.times)||c.times.length!==ids.length)throw new TypeError('candidate');
   seen.add(c.id);const times=new Map();
   for(const row of c.times){
     if(!ids.includes(row?.stateId)||times.has(row.stateId)||!tick(row.seconds)||row.seconds>window||typeof row.requiresMove!=='boolean')throw new TypeError('state metric');
     times.set(row.stateId,row);
   }
   const seconds=ids.map(id=>times.get(id).seconds);
   let lo=window,hi=0;for(const t of seconds){lo=Math.min(lo,t);hi=Math.max(hi,t);}
   const burden=scale(hi,window);
   return {id:c.id,scores:[1000-Math.abs(burden-targetDifficulty),1000-scale(hi-lo,window),scale(ids.filter(id=>times.get(id).requiresMove).length,ids.length)]};
 }).sort((a,b)=>cmp(a.id,b.id));
}
export function compareWeightFixtures({stateIds,candidates,window,targetDifficulty,weightSets,seeds}){
 const scored=scoreFixtureCandidates({stateIds,candidates,window,targetDifficulty});
 if(!Array.isArray(weightSets)||!weightSets.length||!Array.isArray(seeds)||!seeds.length||new Set(seeds).size!==seeds.length)throw new TypeError('comparison inputs');
 const seen=new Set(),rows=[];
 for(const w of weightSets){
   if(typeof w?.id!=='string'||!w.id||seen.has(w.id)||!Array.isArray(w.weights)||w.weights.length!==3)throw new TypeError('weight set');
   seen.add(w.id);
   for(const method of ['M1','M2a','M2b','M2c']){
     const draws=[...seeds].sort((a,b)=>a-b).map(seed=>({seed,...selectScoredFixture({candidates:scored,weights:w.weights,seed,method})}));
     rows.push({weightId:w.id,method,draws});
   }
 }
 return {scored,rows:rows.sort((a,b)=>cmp(a.weightId,b.weightId)||cmp(a.method,b.method))};
}
