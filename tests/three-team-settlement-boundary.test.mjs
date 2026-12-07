import test from "node:test";
import assert from "node:assert/strict";
import {roleCandidates,publicProjection} from "../experiments/three-team-settlement-contract/boundary.mjs";
const record={roles:{runner:"R",hunters:["A","B"]},captureTeams:["A","B"],captor:"A",allocations:[{team:"A",points:30},{team:"B",points:30}]};
test("role candidate follows actual captor, not score receiver; no mutation",()=>{
 const x={record,completed:{R:1,A:0,B:0},model:"M0"};
 assert.deepEqual(roleCandidates(x),{kind:"candidate-only",candidates:["A"]});
 assert.deepEqual(roleCandidates({...x,record:{...record,allocations:[{team:"B",points:60}]}}),roleCandidates(x));
 assert.deepEqual(roleCandidates({...x,completed:{R:1,A:1,B:0}}).candidates,["B"]);
 for(const model of ["M1","M2"])assert.deepEqual(roleCandidates({...x,model}).candidates,["A","B"]);
 assert.equal(x.completed.A,0);
});
test("stop or missing settled record cannot select a role",()=>{
 assert.deepEqual(roleCandidates({record,completed:{R:1,A:0,B:0},model:"M0",stop:true}),{kind:"hold",candidates:[]});
 assert.equal(roleCandidates({record:null,model:"M2"}).kind,"hold");
 assert.throws(()=>roleCandidates({record:{...record,captor:"R"},completed:{R:1,A:0,B:0},model:"M0"}));
});
test("public projection is fixed-time and allowlisted",()=>{
 const x={tick:9,publicPhase:"running",publication:{authorized:true,at:10,inning:"i",reason:"capture",privateNote:"secret"},position:"x",privateSub:"a",refusal:"hidden"};
 assert.equal(publicProjection(x).settlement,null);
 assert.deepEqual(publicProjection(x),publicProjection({...x,position:"y",privateSub:"b",refusal:"other"}));
 assert.deepEqual(publicProjection({...x,tick:10}).settlement,{inning:"i",reason:"capture"});
 assert.throws(()=>publicProjection({...x,publication:{...x.publication,authorized:false}}));
 assert.throws(()=>publicProjection({...x,safetyCode:"private location"}));
});
