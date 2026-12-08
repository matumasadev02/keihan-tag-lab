import test from "node:test";
import assert from "node:assert/strict";
import {advanceScored} from "../experiments/three-team-settlement-contract/scored.mjs";
import {emptyCaptureLedger} from "../experiments/three-team-settlement-contract/capture.mjs";
import {beginAgreement,applyAgreement} from "../experiments/three-team-settlement-contract/agreement.mjs";
import {settleAgreedCapture} from "../experiments/three-team-settlement-contract/agreement-settlement.mjs";
import {emptyLedger,settleWithBC} from "../engine/adjudication/adjudicate.mjs";
const teams=["A","B","C"],zero=()=>({A:0,B:0,C:0});
const start=()=>({match:"m",teams,model:"M1",remaining:9,cap:2,phase:"running",runner:"A",inning:"i1",completed:zero(),planned:zero(),captureTotals:zero(),runnerTotals:zero(),consumedTotal:0,objective:"roleRank",applied:[]});
function settle(s,captor=null,variant="Eprime"){
 const hunters=teams.filter(t=>t!==s.runner),cfg={inning:s.inning,s:0,T:2,W:1,V:1,now:4,closedThrough:3,hard:20,stop:null,runner:s.runner,hunters,systemActors:["S"],mainPlan:[]};
 const raw=captor?[{gate:true,inning:s.inning,id:"e1",seq:1,tick:1,receipt:1,verdict:"verified",resolvedAt:1,kind:"capture",target:null,actor:captor}]:[];
 const source=settleWithBC({match:"m",revision:"r1",config:cfg,raw,ledger:emptyLedger()});let a=beginAgreement({inning:s.inning,hunters,variant,share:3,start:0,deadline:2});
 for(const actor of hunters)a=applyAgreement(a,{kind:"consent",actor,tick:0,inning:s.inning}).state;
 if(variant==="F3")a=applyAgreement(a,{kind:"release",actor:captor,tick:0,inning:s.inning}).state;
 const result=settleAgreedCapture({snapshot:{match:"m",revision:"r1",closedThrough:2,unresolved:false,state:a},match:"m",inning:s.inning,revision:"r1",roles:{runner:s.runner,hunters},policy:{version:"research",share:0,simultaneous:"attributed",Q:60,coin:null},source,adjudicationLedger:source.ledger,ledger:emptyCaptureLedger()});assert.equal(result.kind,"settled");return result.ledger;
}
test("complete balanced cycle ranks from D020 runner and capture totals, with F burn separate",()=>{let s=start();for(const [captor,variant,nextRunner,nextInning] of [["B","F3","B","i2"],[null,"Eprime","C","i3"],[null,"Eprime",null,null]]){const inning=s.inning,ledger=settle(s,captor,variant),r=advanceScored({state:s,ledger,inning,nextRunner,nextInning});assert.equal(r.kind,"advanced");s=r.state;assert.equal(advanceScored({state:s,ledger,inning}).kind,"duplicate");}assert.deepEqual(s.runnerTotals,{A:20,B:40,C:40});assert.deepEqual(s.captureTotals,{A:0,B:30,C:0});assert.equal(s.consumedTotal,30);assert.deepEqual(s.ranking,{A:0,B:1,C:.5});assert.equal(s.phase,"ended");});
test("invalid consumed pool or missions hold without updating any score",()=>{const s=start(),ledger=settle(s,"B","F3"),x={state:s,ledger,inning:"i1",nextRunner:"B",nextInning:"i2"};for(const patch of [{consumed:31},{agreement:{...ledger.records[0].agreement,releasedBy:["C"]}},{sourceResult:{...ledger.records[0].sourceResult,main:[{id:"x"}]}}]){const r=advanceScored({...x,ledger:{records:[{...ledger.records[0],...patch}]}});assert.equal(r.kind,"review-required");assert.deepEqual(r.state,s);}assert.equal(advanceScored({...x,stop:true}).kind,"review-required");});
