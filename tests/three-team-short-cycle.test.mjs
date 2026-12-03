import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {configs,evaluateShort,nextCap,shortKernel,strictHunterAction} from "../experiments/three-team-short-cycle/solve.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows;
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-10,`${a} vs ${b}`);
const compare=(a,b)=>{if(typeof a==="number")near(a,b);else if(a&&typeof a==="object"){assert.deepEqual(Object.keys(a),Object.keys(b));for(const k of Object.keys(a))compare(a[k],b[k]);}else assert.equal(a,b);};
function independent(runner,action,mode){
 const h=[0,1,2].filter(j=>j!==runner),rates={low:[1,2,1,2],symmetric:[2,4,2,4],asymmetric:[2,4,4,6],high:[4,6,4,6]}[mode],counts={};
 for(let x=0;x<8;x++)for(let y=0;y<8;y++)for(let coin=0;coin<2;coin++){
  const hits=h.filter((j,k)=>action[j]&&(k?y:x)<rates[2*k+action[runner]]);
  const cap=hits.length===0?null:hits.length===1?hits[0]:hits[coin],key=JSON.stringify([1,cap]);counts[key]=(counts[key]??0)+64;
 }
 return counts;
}
test("reservation boundaries and all 96 one-tick kernels",()=>{
 // Positive strict wait in a two-action short inning would be lost by reading index 2.
 assert.equal(strictHunterAction(1,0,[.75,.25]),true);
 assert.equal(strictHunterAction(1,0,[.25,.75]),false);
 assert.equal(strictHunterAction(1,0,[.5,.5]),false);
 assert.equal(strictHunterAction(1,1,[.25,.75]),false); // immediate, not delay
 assert.equal(strictHunterAction(2,0,[.75,.1,.25]),true);
 assert.equal(strictHunterAction(2,1,[.1,.75,.25]),true);
 assert.equal(strictHunterAction(2,1,[.1,.25,.75]),false);
 assert.equal(strictHunterAction(2,0,[.5+5e-11,.2,.5]),false);
 assert.throws(()=>strictHunterAction(1,0,[.75,.25,0]));
 assert.throws(()=>strictHunterAction(1,0,[.75,NaN]));
 for(let t=0;t<=20;t++){assert.equal(nextCap(t,"short-tail",3),t>=9?2:t>=6?1:0);assert.equal(nextCap(t,"cycle-captor",3),t>=9?2:0);assert.equal(nextCap(t,"fixed-three",3),0);assert.equal(nextCap(t,"short-tail",0),t>=9?2:0);}
 for(let i=0;i<3;i++)for(let m=0;m<8;m++)for(const mode of ["low","symmetric","asymmetric","high"]){const a=[0,1,2].map(j=>(m>>j)&1),x=shortKernel(i,a,mode,1);assert.equal(x.reduce((s,o)=>s+o.w,0),8192);assert.deepEqual(Object.fromEntries(x.map(o=>[JSON.stringify([o.L,o.c]),o.w])),independent(i,a,mode));}
});
for(const B of [13,16,19])test("reproduce B"+B,()=>{
 const saved=read("../experiments/three-team-short-cycle/B"+B+".json"),cs=configs().filter(c=>c.B===B);assert.equal(cs.length,16);assert.equal(saved.length,16);
 for(let i=0;i<cs.length;i++){const x=evaluateShort(cs[i]);compare(x,saved[i]);assert.equal(x.status,"verified");assert.ok(x.maxSubgameRegret<=1e-8);near(x.forward.unequal,0);near(x.forward.shortInnings,3*x.forward.shortProbability);for(const v of x.forward.plannedRunner)near(v,x.forward.plannedRunner[0]);assert.ok(x.forward.missionSuccess<=x.forward.missionAttempts+1e-10);}
});
test("matched references, time savings and residual delay",()=>{
 const rows=[13,16,19].flatMap(B=>read("../experiments/three-team-short-cycle/B"+B+".json")),old=["cycle-captor","cycle-uniform"].flatMap(n=>read("../experiments/three-team-incentive-sensitivity/"+n+".json")),keys=["B","policy","priority","bonus","mode","objective","selection"];
 let matched=0;for(const x of rows){const y=old.find(y=>keys.every(k=>x[k]===y[k]));if(y){for(const k of Object.keys(y.forward))compare(x.forward[k],y.forward[k]);matched++;}}
 assert.equal(matched,8);assert.equal(rows.reduce((s,x)=>s+x.states,0),185208);assert.equal(rows.filter(x=>x.strictDelayStates>0).length,7);assert.equal(rows.filter(x=>x.strictWaitStates>0).length,0);
 const find=(B,policy,reward)=>rows.find(x=>x.B===B&&x.policy===policy&&x.reward===reward&&x.priority==="uniform"&&x.selection==="wait");
 near(find(16,"short-tail","fixed").forward.innings,6);near(find(16,"short-tail","fixed").forward.unused,1.5751499123871326);
 assert.ok(find(19,"short-tail","fixed").forward.strictDelayProbability>find(19,"cycle-captor","fixed").forward.strictDelayProbability);
 near(find(19,"short-tail","prorated").forward.strictDelayProbability,find(19,"cycle-captor","fixed").forward.strictDelayProbability);
});
