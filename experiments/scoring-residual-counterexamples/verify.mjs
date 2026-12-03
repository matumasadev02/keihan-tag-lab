import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {runResidual,summarize} from "./compare.mjs";
const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),"utf8"));
const mode=process.argv[2]??"original",tie=process.argv[3]??"wait";
if(!["original","commonMiss","commonWait"].includes(mode)||!["wait","withdraw"].includes(tie))throw Error("invalid variant");
const expected=read("./"+mode+"-"+tie+".json"),rows=runResidual(mode,tie);
const project=x=>({p:x.p,a:x.a,B:x.B,model:x.model,kernel:x.kernel,method:x.method,utilityA:x.utilityA,strict:x.metrics.matchProbability,gap:x.metrics.maxReachedGap,...(tie==="wait"?{defense:x.defense.map(d=>({id:d.id,lossA:d.lossA,lossB:d.lossB,bothDelta:d.bothDelta}))}:{}),innings:x.stats.innings,extraProbability:x.metrics.byRound[2]?.reach??0});
const key=x=>[x.p,x.a,x.B,x.model,x.kernel,x.method].join("|");
const map=new Map(rows.map(x=>[key(x),project(x)]));
assert.equal(rows.length,96);assert.equal(map.size,96);assert.equal(expected.conditions,96);assert.equal(expected.rows.length,96);assert.equal(new Set(expected.rows.map(key)).size,96);assert.equal(expected.mode,mode);assert.equal(expected.tie,tie);
let numeric=0,exact=0,classified=0;
const eps=1e-9,tol=1e-10,sign=x=>x>eps?1:x< -eps?-1:0;
function check(a,b,path){
 if(typeof b==="number"){assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol,path+" "+a+" vs "+b);numeric++;if(/(?:lossA|lossB|bothDelta|\.gap\[|\.strict\[)/.test(path)){assert.equal(sign(a),sign(b),path+" classification");classified++;}return;}
 if(b===null||typeof b!=="object"){assert.equal(a,b,path);exact++;return;}
 assert.ok(a!==null&&typeof a==="object"&&Array.isArray(a)===Array.isArray(b),path);assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),path+" keys");
 for(const k of Object.keys(b))check(a[k],b[k],Array.isArray(b)?path+"["+k+"]":path+"."+k);
}
for(const x of expected.rows)check(map.get(key(x)),x,"row "+key(x));
check(JSON.parse(JSON.stringify(summarize(rows))),expected.groups,"groups");
if(tie==="withdraw"){
 const wait=new Map(read("./"+mode+"-wait.json").rows.map(x=>[key(x),x]));
 const paired=["role50","extra10"].map(method=>{const a=[...map.values()].filter(x=>x.method===method),max=f=>Math.max(...a.map(x=>f(x,wait.get(key(x)))));return {method,value:max((x,y)=>Math.abs(x.utilityA-y.utilityA)),strict:max((x,y)=>Math.abs(x.strict[3]-y.strict[3])),gapByAction:max((x,y)=>Math.max(...x.gap.map((v,i)=>Math.abs(v-y.gap[i])))),maxGap:max((x,y)=>Math.abs(Math.max(...x.gap)-Math.max(...y.gap)))};});
 check(paired,expected.paired,"paired");
}
if(mode==="original"&&tie==="wait"){
 const old=new Map(read("../scoring-interaction-confirmation/baseline.json").rows.map(x=>[key(x),x]));
 let referenceChecks=0;
 for(const x of map.values())if(x.method==="role50"){const b=old.get(key(x));check(x.utilityA,b.utilityA,"reference.utilityA");check(x.strict,b.strict,"reference.strict");check(x.gap,b.localGap,"reference.gap");for(let i=0;i<5;i++)for(const k of ["lossA","lossB","bothDelta"])check(x.defense[i][k],b.defense[i][k],"reference."+k);referenceChecks+=24;}
 assert.equal(referenceChecks,expected.referenceChecks);assert.equal(referenceChecks,1152);
}
console.log(JSON.stringify({node:process.version,mode,tie,conditions:96,forwardChecks:192,swapChecks:96,restrictedValues:tie==="wait"?3072:0,numeric,exact,classified,tolerance:tol}));
