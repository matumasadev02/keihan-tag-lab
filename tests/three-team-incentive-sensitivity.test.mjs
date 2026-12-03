import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {profiles,kernel} from "../experiments/three-team-continuation/solve.mjs";
import {configs,evaluateSensitivity,kernelSensitivity} from "../experiments/three-team-incentive-sensitivity/solve.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows;
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-10,`${a} vs ${b}`);
const compare=(a,b)=>{if(typeof a==="number")near(a,b);else if(a&&typeof a==="object"){assert.deepEqual(Object.keys(a),Object.keys(b));for(const k of Object.keys(a))compare(a[k],b[k]);}else assert.equal(a,b);};
const names=["baseline-captor","baseline-uniform","cycle-captor","cycle-uniform"];
const group=c=>(c.policy==="baseline"?"baseline":"cycle")+"-"+c.priority;
test("kernel matches original quarter-grid and independent eighth-grid enumeration",()=>{
 for(let i=0;i<3;i++)for(const action of profiles(i))for(const mode of ["low","symmetric","asymmetric","high"]){
  const got=kernelSensitivity(i,action,mode),h=[0,1,2].filter(j=>j!==i),v={low:[1,2,1,2],symmetric:[2,4,2,4],asymmetric:[2,4,4,6],high:[4,6,4,6]}[mode],counts={};
  for(let a=0;a<8;a++)for(let b=0;b<8;b++)for(let c=0;c<8;c++)for(let d=0;d<8;d++)for(let coin=0;coin<2;coin++){
   let L=2,cap=null;for(const [t,x,y] of [[1,a,b],[2,c,d]]){const hits=h.filter((j,k)=>action[j]>=(t===1?2:1)&&(k?y:x)<v[2*k+action[i]]);if(hits.length){L=t;cap=hits.length===1?hits[0]:hits[coin];break;}}
   const k=JSON.stringify([L,cap]);counts[k]=(counts[k]??0)+1;
  }
  assert.deepEqual(Object.fromEntries(got.map(o=>[JSON.stringify([o.L,o.c]),o.w])),counts);
  if(mode==="symmetric"||mode==="asymmetric")assert.deepEqual(got,kernel(i,action,mode).map(o=>({...o,w:o.w*16})));
 }
});
for(const name of names)test("reproduce "+name,()=>{
 const saved=read("../experiments/three-team-incentive-sensitivity/"+name+".json"),cs=configs().filter(c=>group(c)===name);
 assert.equal(cs.length,20);assert.equal(saved.length,20);
 for(let i=0;i<cs.length;i++){
  const x=evaluateSensitivity(cs[i]);assert.equal(x.status,"verified");compare(x,saved[i]);assert.ok(x.maxRegret<=1e-10&&x.maxSubgameRegret<=1e-8);
  if(x.policy==="cycle-captor")near(x.forward.unequal,0);
 }
});
test("matched prior rows and cycle counterexamples",()=>{
 const rows=names.flatMap(n=>read("../experiments/three-team-incentive-sensitivity/"+n+".json")),old=read("../experiments/three-team-incentive-isolation/results.json"),keys=["B","policy","priority","bonus","mode","objective","selection"];
 assert.equal(rows.length,80);assert.equal(rows.reduce((s,x)=>s+x.states,0),546300);assert.equal(rows.reduce((s,x)=>s+x.mixedStates,0),85);
 let matched=0;for(const x of rows){const y=old.find(y=>keys.every(k=>x[k]===y[k]));if(y){compare(x.forward,y.forward);compare(x.utility,y.utility);for(const k of ["states","zeroPure","multiplePure","mixedStates","strictDelayStates","strictWaitStates"])assert.equal(x[k],y[k],k);matched++;}}
 assert.equal(matched,12);
 for(const priority of ["captor","uniform"])for(const [B,bonus] of [[19,1],[16,2]]){const x=rows.find(x=>x.B===B&&x.bonus===bonus&&x.priority===priority&&x.policy==="cycle-captor"&&x.objective==="roleRank"&&x.mode==="asymmetric"&&x.selection==="wait");assert.ok(x.forward.strictDelayProbability>0);}
});
