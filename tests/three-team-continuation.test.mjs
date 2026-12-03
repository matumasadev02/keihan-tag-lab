import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {profiles,kernel,terminal,pure,evaluate,runGrid} from "../experiments/three-team-continuation/solve.mjs";
import {finalStates,stagePayoffs} from "../experiments/three-team-stage-equilibria/solve.mjs";
function referenceKernel(runner,action,mode){
 const h=[0,1,2].filter(i=>i!==runner),counts={};
 for(let a=0;a<4;a++)for(let b=0;b<4;b++)for(let c=0;c<4;c++)for(let d=0;d<4;d++)for(let coin=0;coin<2;coin++){
  let L=2,cap=null;
  for(const [t,x,y] of [[1,a,b],[2,c,d]]){
   const hits=h.filter((j,k)=>action[j]>=(t===1?2:1)&&(k?y:x)<1+action[runner]+Number(k===1&&mode==="asymmetric"));
   if(hits.length){L=t;cap=hits.length===1?hits[0]:hits[coin];break;}
  }
  const key=JSON.stringify([L,cap]);counts[key]=(counts[key]??0)+1;
 }
 return counts;
}
function kernelMap(k){return Object.fromEntries(k.map(o=>[JSON.stringify([o.L,o.c]),o.w]));}
test("108 kernels vs 512 equally likely independent draws",()=>{
 for(let i=0;i<3;i++)for(const mode of ["symmetric","asymmetric"])for(const a of profiles(i))assert.deepEqual(kernelMap(kernel(i,a,mode)),referenceKernel(i,a,mode));
});
test("terminal 3B-2 comparison (1536 exact utility vectors)",()=>{
 for(const B of [10,12,16])for(const policy of ["baseline","cycle-captor"]){const states=finalStates(B,policy);for(const s of [states[0],states.at(-1)])for(const bonus of [0,1])for(const mode of ["symmetric","asymmetric"]){const g=stagePayoffs(s,{bonus,mode});for(let bit=0;bit<8;bit++){const action=[0,1,2].map(i=>((bit>>i)&1)*(i===s.i?1:2));for(const k of Object.keys(g)){const u=[0n,0n,0n];for(const o of kernel(s.i,action,mode)){const nn=[...s.n],R=[...s.R],H=[...s.H];nn[s.i]++;R[s.i]+=o.L+(o.c===null&&action[s.i]?bonus:0);if(o.c!==null)H[o.c]+=3;const v=terminal(nn,R,H,k);for(let j=0;j<3;j++)u[j]+=BigInt(o.w)*v[j];}assert.deepEqual(u,g[k][bit].map(BigInt));}}}}
});
test("pure search includes both hunter alternatives and rejects synthetic no-pure game",()=>{
 const a=profiles(0),u=a.map(x=>{const eq=x[0]===x[1]%2;return [BigInt(Number(eq)),BigInt(Number(!eq)),0n];});
 assert.deepEqual(pure(u,a).eq,[]);assert.equal(pure(a.map(()=>[0n,0n,0n]),a).eq.length,18);
 const z=pure(a.map(x=>[0n,BigInt(x[1]),BigInt(x[2])]),a);assert.equal(z.eq.length,2);for(const k of z.eq)assert.deepEqual(a[k].slice(1),[2,2]);
});
test("all 216 rows reproduce; fixed-policy reference and pure-certification boundaries",()=>{
 const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows;
 const saved=read("../experiments/three-team-continuation/results.json"),old=read("../experiments/three-team-cycle-aggregation/results.json"),rows=runGrid();
 assert.equal(rows.length,216);assert.deepEqual(rows,saved);
 const close=(a,b)=>assert.ok(Math.abs(a-b)<=1e-9,`${a} vs ${b}`);
 for(const x of rows.filter(x=>x.selection==="fixed"&&x.mode==="symmetric")){
  const z=old.find(z=>z.B===x.B&&z.policy===x.policy&&z.initial==="uniform"&&z.hazards.every(p=>p===.25));assert.ok(z);
  for(const [key,oldKey] of [["innings","innings"],["unused","unused"],["captures","captures"],["active","active"],["extra","extraProbability"],["unequal","unequalRunnerProbability"]])close(x.forward[key],z[oldKey]);
  const prior=z[x.objective==="sumRank"?"sumUtility":x.objective==="roleRank"?"roleUtility":x.objective==="sumWin"?"sumWin":"roleWin"];x.utility.forEach((u,j)=>close(u,prior[j]));
 }
 const strategic=rows.filter(x=>x.selection!=="fixed");assert.equal(strategic.length,144);assert.equal(strategic.filter(x=>x.certifiedPure).length,140);for(const x of strategic){assert.equal(x.certifiedPure,x.zeroPure===0);assert.equal(x.selectedFallback,x.zeroPure);if(x.certifiedPure)assert.equal(x.maxRegret,0);if(x.policy==="cycle-captor")assert.equal(x.forward.unequal,0);}
 assert.ok(strategic.some(x=>x.forward.strictDelayProbability>0));assert.ok(strategic.some(x=>!x.certifiedPure&&x.forward.fallbackProbability===0&&x.maxRegret>0));
});
