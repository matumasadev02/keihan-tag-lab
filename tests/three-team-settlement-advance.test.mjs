import test from "node:test";
import assert from "node:assert/strict";
import {advanceSynthetic} from "../experiments/three-team-settlement-contract/advance.mjs";
import {emptyCaptureLedger,settleCapturePool} from "../experiments/three-team-settlement-contract/capture.mjs";
import {emptyLedger,settleWithBC} from "../engine/adjudication/adjudicate.mjs";
const teams=["A","B","C"],zeros=()=>({A:0,B:0,C:0});
const start=(model="M2",remaining=9)=>({match:"m",teams,model,remaining,cap:2,phase:"running",runner:"A",inning:"i1",completed:zeros(),planned:zeros(),captureTotals:zeros(),applied:[]});
function settled(state,captor=null){
 const hunters=teams.filter(x=>x!==state.runner),config={inning:state.inning,s:0,T:state.cap,W:1,V:1,now:state.cap+2,closedThrough:state.cap+1,hard:20,stop:null,runner:state.runner,hunters,systemActors:["S"],mainPlan:[]};
 const raw=captor?[{gate:true,inning:state.inning,id:"e1",seq:1,tick:1,receipt:1,verdict:"verified",resolvedAt:1,kind:"capture",target:null,actor:captor}]:[];
 const source=settleWithBC({match:"m",revision:"r1",config,raw,ledger:emptyLedger()});
 assert.equal(source.kind,"settled");
 return settleCapturePool({match:"m",inning:state.inning,revision:"r1",roles:{runner:state.runner,hunters},policy:{version:"synthetic",share:2,simultaneous:"attributed",Q:30*state.cap,coin:null},source,adjudicationLedger:source.ledger,ledger:emptyCaptureLedger()}).ledger;
}
test("actual D020 cap results advance a full balanced cycle with no capture points",()=>{
 let state=start();for(const [nextRunner,nextInning] of [["B","i2"],["C","i3"],[null,null]]){const inning=state.inning,ledger=settled(state),r=advanceSynthetic({state,ledger,inning,nextRunner,nextInning});assert.equal(r.kind,"advanced");state=r.state;assert.equal(advanceSynthetic({state,ledger,inning}).kind,"duplicate");}
 assert.equal(state.phase,"ended");assert.equal(state.remaining,0);assert.deepEqual(state.completed,{A:1,B:1,C:1});assert.deepEqual(state.planned,{A:2,B:2,C:2});assert.deepEqual(state.captureTotals,zeros());
});
test("M0 priority is captor not points; invalid next role or stop does not change state",()=>{
 const state=start("M0",12),ledger=settled(state,"B"),x={state,ledger,inning:"i1",nextRunner:"B",nextInning:"i2"};
 const r=advanceSynthetic(x);assert.equal(r.kind,"advanced");assert.deepEqual(r.state.captureTotals,{A:0,B:48,C:12});assert.equal(r.state.remaining,10);assert.deepEqual(state.completed,zeros());
 for(const y of [{...x,nextRunner:"C"},{...x,stop:true},{...x,nextInning:"i1"},{...x,ledger:emptyCaptureLedger()}]){const h=advanceSynthetic(y);assert.equal(h.kind,"review-required");assert.deepEqual(h.state,state);}
 assert.equal(advanceSynthetic({...x,state:r.state,ledger:{records:ledger.records.map(q=>({...q,revision:"r2"}))}}).why,"settlement-conflict");
});
test("M2 allows short final cycle, M1 stops at same boundary",()=>{
 for(const model of ["M1","M2"]){
 let state=start(model,15);for(const [nextRunner,nextInning] of [["B","i2"],["C","i3"],[model==="M2"?"A":null,model==="M2"?"i4":null]]){const r=advanceSynthetic({state,ledger:settled(state),inning:state.inning,nextRunner,nextInning});assert.equal(r.kind,"advanced");state=r.state;}
 assert.equal(state.remaining,6);assert.equal(state.cap,model==="M2"?1:0);
 if(model==="M2"){for(const [nextRunner,nextInning] of [["B","i5"],["C","i6"],[null,null]]){const r=advanceSynthetic({state,ledger:settled(state),inning:state.inning,nextRunner,nextInning});assert.equal(r.kind,"advanced");state=r.state;}assert.equal(state.remaining,0);assert.deepEqual(state.planned,{A:3,B:3,C:3});}
 assert.equal(state.phase,"ended");
 }
});
