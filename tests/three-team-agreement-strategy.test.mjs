import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {evaluate,configs,choose,deterministic} from "../experiments/three-team-agreement-strategy/solve.mjs";
import {actions,limits,sum} from "../experiments/three-team-agreement-reachability/solve.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows;
const all=()=>["B13","B16-M0","B16-M1","B16-M2-low","B16-M2-high"].flatMap(n=>read("../experiments/three-team-agreement-strategy/"+n+".json"));
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-9,`${a} != ${b}`);
test("pure ties and genuine mixed equilibrium selection",()=>{
 const a=actions(0,1),u=a.map(()=>[.5,.5,.5]);
 assert.deepEqual(choose(u,a,0,"pursue").p,[[1,0],[0,1],[0,1]]);
 assert.deepEqual(choose(u,a,0,"wait").p,[[1,0],[1,0],[1,0]]);
 const v=a.map(([x,y,z])=>[.5+(x===y?.25:-.25),.5+(x===y?-.25:.25),.5-.1*z]);
 for(const selection of ["pursue","wait"]){const m=choose(v,a,0,selection);assert.equal(m.pureCount,0);assert.ok(m.checked.maxRegret<=1e-10);near(m.p[0][0],.5);near(m.p[1][0],.5);near(m.p[2][0],1);}
});
test("zero-share reference and exact full graph counts",()=>{
 const rows=all(),old=["baseline-captor","cycle-uniform"].flatMap(n=>read("../experiments/three-team-incentive-sensitivity/"+n+".json")).concat([13,16].flatMap(B=>read("../experiments/three-team-short-cycle/B"+B+".json"))),reach=read("../experiments/three-team-agreement-reachability/results.json");
 let matched=0;
 for(const x of rows){const z=reach.find(y=>y.B===x.B&&y.model===x.model&&y.share===x.share);assert.ok(z);for(const k of ["states","terminalStates","edges"])assert.equal(x[k],z[k]);if(x.share)continue;
  const y=old.find(y=>y.B===x.B&&y.mode===x.mode&&y.bonus===x.bonus&&y.objective===x.objective&&y.selection===x.selection&&(x.model==="M0"?y.policy==="baseline"&&y.priority==="captor":x.model==="M1"?y.policy==="cycle-captor"&&y.priority==="uniform":y.policy==="short-tail"&&y.priority==="uniform"&&y.reward==="prorated"));if(!y)continue;
  for(const k of ["states","zeroPure","multiplePure","mixedStates","strictDelayStates","strictWaitStates"])assert.equal(x[k],y[k]);
  for(let j=0;j<3;j++)near(x.utility[j],y.utility[j]);
  for(const [k,v] of Object.entries(y.forward)){if(!(k in x.forward))continue;if(Array.isArray(v))v.forEach((w,j)=>near(w,x.forward[k][j]));else near(v,x.forward[k]);}
  matched++;
 }assert.equal(matched,10);
});
test("saved verified grid, probability conservation and strict paid waiting",()=>{
 const rows=all();assert.equal(rows.length,48);assert.equal(sum(rows.map(x=>x.states)),144762);assert.equal(sum(rows.map(x=>x.mixedStates)),69);
 for(const x of rows){assert.equal(x.status,"verified");assert.equal(x.states,x.expanded);assert.ok(x.maxRegret<=1e-10&&x.maxSubgameRegret<=1e-8);assert.ok(x.states+x.terminalStates<=limits.states&&x.workEdges<=limits.edges);
  const f=x.forward;near(f.mass,1);near(f.active+f.innings+f.unused+1,x.B);near(sum(f.utility),1.5);
  for(let j=0;j<3;j++){near(f.utility[j],x.utility[j]);assert.ok(f.strictWaitingPartnerPoints[j]<=f.waitingPartnerPoints[j]+1e-9&&f.waitingPartnerPoints[j]<=f.partnerPoints[j]+1e-9);}
  for(const k of ["strictDelayProbability","strictWaitProbability","mixedProbability","waitCaptureProbability"])assert.ok(f[k]>=0&&f[k]<=1+1e-9);
  if(!x.share)near(sum(f.partnerPoints),0);
 }
 const pick=(model,share)=>rows.find(x=>x.B===16&&x.model===model&&x.share===share&&x.selection==="wait").forward;
 near(pick("M0",5).strictWaitProbability,.3212845162035826);
 near(pick("M2",3).strictWaitProbability,.012778237462043762);
 assert.ok(sum(pick("M2",3).strictWaitingPartnerPoints)>0);
});
test("four resource guards never emit partial equilibrium results",()=>{
 const c=configs([13])[0];for(const [k,v,reason] of [["states",1,"states"],["edges",1,"edges"],["rssMiB",1,"rss"],["ms",1,"time"]]){
  let tick=0;const x=evaluate(c,{budget:{...limits,[k]:v},rss:()=>2,clock:()=>k==="ms"?tick++:0});assert.equal(x.status,"unresolved");assert.equal(x.reason,reason);assert.equal(x.countsAreLowerBounds,true);assert.equal(x.forward,undefined);assert.equal(x.utility,undefined);
 }
});

test("B19 strategic extension matches reachability and zero-share legacy",()=>{
 const rows=["B19-M0-zero","B19-M0-twenty","B19-M0-thirty","B19-M0-fifty","B19-M1","B19-M2-low","B19-M2-high"].flatMap(n=>read("../experiments/three-team-agreement-strategy/"+n+".json"));
 const reach=["B19-M0-M1","B19-M2"].flatMap(n=>read("../experiments/three-team-agreement-reachability/"+n+".json"));
 const old=["baseline-captor","cycle-uniform"].flatMap(n=>read("../experiments/three-team-incentive-sensitivity/"+n+".json")).concat(read("../experiments/three-team-short-cycle/B19.json"));
 assert.equal(rows.length,24);assert.equal(sum(rows.map(x=>x.states)),303618);assert.equal(sum(rows.map(x=>x.mixedStates)),346);
 assert.equal(Math.max(...rows.map(x=>x.workEdges)),2957691);assert.equal(Math.max(...rows.map(x=>x.states+x.terminalStates)),65267);
 assert.equal(new Set(rows.map(x=>JSON.stringify([x.B,x.model,x.share,x.selection]))).size,24);
 let matched=0;
 for(const x of rows){
  assert.equal(x.B,19);assert.equal(x.status,"verified");assert.equal(x.states,x.expanded);assert.ok(x.maxRegret<=1e-10&&x.maxSubgameRegret<=1e-8);
  assert.ok(x.states+x.terminalStates<=limits.states&&x.workEdges<=limits.edges);
  const z=reach.find(y=>y.B===x.B&&y.model===x.model&&y.share===x.share);assert.ok(z);for(const k of ["states","terminalStates","edges"])assert.equal(x[k],z[k]);
  const f=x.forward;near(f.mass,1);near(f.active+f.innings+f.unused+1,x.B);near(sum(f.utility),1.5);
  for(let j=0;j<3;j++){near(f.utility[j],x.utility[j]);assert.ok(f.strictWaitingPartnerPoints[j]<=f.waitingPartnerPoints[j]+1e-9&&f.waitingPartnerPoints[j]<=f.partnerPoints[j]+1e-9);}
  for(const k of ["strictDelayProbability","strictWaitProbability","mixedProbability","waitCaptureProbability"])assert.ok(f[k]>=0&&f[k]<=1+1e-9);
  if(x.share)continue;near(sum(f.partnerPoints),0);
  const y=old.find(y=>y.B===x.B&&y.mode===x.mode&&y.bonus===x.bonus&&y.objective===x.objective&&y.selection===x.selection&&(x.model==="M0"?y.policy==="baseline"&&y.priority==="captor":x.model==="M1"?y.policy==="cycle-captor"&&y.priority==="uniform":y.policy==="short-tail"&&y.priority==="uniform"&&y.reward==="prorated"));assert.ok(y);
  for(const k of ["states","zeroPure","multiplePure","mixedStates","strictDelayStates","strictWaitStates"])assert.equal(x[k],y[k]);for(let j=0;j<3;j++)near(x.utility[j],y.utility[j]);
  for(const [k,v] of Object.entries(y.forward)){if(!(k in f))continue;if(Array.isArray(v))v.forEach((w,j)=>near(w,f[k][j]));else near(v,f[k]);}matched++;
 }
 assert.equal(matched,6);
 const pick=(model,share)=>rows.find(x=>x.model===model&&x.share===share&&x.selection==="wait").forward;
 near(pick("M0",5).strictWaitProbability,.3415454707216647);near(pick("M1",5).strictWaitProbability,.13354810280399745);near(pick("M2",5).strictWaitProbability,.13354810280399745);
 assert.ok(pick("M1",2).strictWaitProbability>0&&pick("M2",3).strictWaitProbability>0);
});
