import test from "node:test";
import assert from "node:assert/strict";
import {evaluate,grid} from "../experiments/scoring-interaction-confirmation/solve.mjs";
import {boundaryGrid,project} from "../experiments/scoring-stopping-boundary/compare.mjs";
const c={p:.75,a:.75,B:21,model:"S1_H2",kernel:"sticky",method:"role50"};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} vs ${b}`);
test("stopping controls preserve D016 and account for time",()=>{
 assert.equal(grid().length,144);assert.equal(boundaryGrid().length,48);
 const d=evaluate(c,"original","wait",true,true),legacy=evaluate(c,"original","wait",true,true,"D016");
 assert.deepEqual(d,legacy);close(Math.max(...d.metrics.maxReachedGap),.7724609375);
 for(const stop of ["paired","fixedSlots","fixed2"]){
  const r=evaluate(c,"original","wait",true,true,stop),p=project(r,stop);
  close(p.active+p.idle+p.innings+p.unused+2,c.B);
  close(p.strict,0);close(p.gap,0);close(p.defense,0);
  if(stop==="paired"){close(p.oddTerminalMass,0);close(r.utilityA,.5);assert.ok(p.extraProbability>0&&p.extraProbability<=1+1e-9);}
  if(stop==="fixedSlots"){close(p.innings,3);close(p.oddTerminalMass,1);assert.ok(p.idle>0);}
  if(stop==="fixed2"){close(p.innings,2);close(p.extraProbability,0);}
 }
 assert.throws(()=>evaluate(c,"original","wait",false,false,"invalid"));
});
