import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {outcomes,nextRunners,rank,evaluate,grid,runGrid} from "../experiments/three-team-fixed-policy/solve.mjs";
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} vs ${b}`);
test("independent hazards and unique attribution",()=>{
 const a=outcomes([.25,.25,.25],0);
 close(a.filter(x=>x.captor!==null).reduce((s,x)=>s+x.prob,0),1-(.75**4));
 close(a.filter(x=>x.simultaneous).reduce((s,x)=>s+x.prob,0),.0625*(1+.5625));
 close(a.reduce((s,x)=>s+x.L*x.prob,0),1+.5625);
 assert.ok(a.every(x=>x.captor!==0));assert.throws(()=>outcomes([0,0,NaN],0));
});
test("D015 candidate priority, no consecutive runner, tied rank",()=>{
 assert.deepEqual(nextRunners(1,[1,1,0],0),{candidates:[2],choices:[2]});
 assert.deepEqual(nextRunners(0,[1,0,0],2),{candidates:[1,2],choices:[2]});
 assert.deepEqual(nextRunners(2,[1,1,1],null),{candidates:[0,1],choices:[0,1]});
 assert.deepEqual(rank([3,3,0]).map(x=>x.utility),[.75,.75,0]);
 assert.deepEqual(rank([3,3,3]).map(x=>x.win),[1/3,1/3,1/3]);
});
test("boundary deterministic cases and all fixed-policy rows",()=>{
 const no=evaluate({B:10,hazards:[0,0,0],initial:0});close(no.innings,3);close(no.captures,0);close(no.active,6);close(no.unused,0);
 const yes=evaluate({B:14,hazards:[1,1,1],initial:"uniform"});close(yes.innings,6);close(yes.captures,6);close(yes.simultaneous,6);close(yes.unused,1);
 assert.equal(grid().length,60);const rows=runGrid();assert.equal(rows.length,60);
 for(const r of rows.filter(x=>x.initial==="uniform"&&x.hazards.every(p=>p===x.hazards[0])))for(let i=0;i<3;i++){close(r.utility[i],.5);close(r.winShare[i],1/3);}
 const a=evaluate({B:14,hazards:[.25,.5,.75],initial:0}),b=evaluate({B:14,hazards:[.75,.25,.5],initial:1});
 for(const k of ["utility","winShare","runnerCounts","hunterCounts","runnerPoints","hunterPoints","captureByTeam"])for(let i=0;i<3;i++)close(a[k][i],b[k][(i+1)%3]);
 assert.throws(()=>evaluate({B:9,hazards:[0,0,0]}));
});

test("all 60 saved rows reproduce",()=>{
 const expected=JSON.parse(readFileSync(new URL("../experiments/three-team-fixed-policy/results.json",import.meta.url),"utf8")).rows;
 const actual=runGrid();assert.equal(expected.length,60);
 const check=(a,b)=>{if(typeof b==="number"){close(a,b);return;}if(b===null||typeof b!=="object"){assert.equal(a,b);return;}assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort());for(const k of Object.keys(b))check(a[k],b[k]);};
 check(actual,expected);
});
