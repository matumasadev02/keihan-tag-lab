import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {runBoundary,project,summary,variants} from "./compare.mjs";
const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),"utf8"));
const stop=process.argv[2]??"D016",mode=process.argv[3]??"original",tie=process.argv[4]??"wait";
if(!variants.includes(stop)||![["original","wait"],["commonMiss","wait"],["commonWait","wait"],["original","withdraw"]].some(([m,t])=>m===mode&&t===tie))throw Error("invalid variant");
const expected=read("./"+stop+"-"+mode+"-"+tie+".json"),rows=runBoundary(stop,mode,tie).map(x=>project(x,stop));
const key=x=>[x.p,x.a,x.B,x.model,x.kernel,x.method,x.stop].join("|");
const map=new Map(rows.map(x=>[key(x),x]));
assert.equal(rows.length,48);assert.equal(map.size,48);assert.equal(expected.rows.length,48);assert.equal(new Set(expected.rows.map(key)).size,48);assert.equal(expected.stop,stop);assert.equal(expected.mode,mode);assert.equal(expected.tie,tie);
let numeric=0,exact=0,classified=0;
const tol=1e-10,eps=1e-9,sign=x=>x>eps?1:x< -eps?-1:0;
function check(a,b,path){
 if(typeof b==="number"){assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol,path+" "+a+" vs "+b);numeric++;if(/(?:strict|gap|defense)$/.test(path)){assert.equal(sign(a),sign(b),path+" classification");classified++;}return;}
 if(b===null||typeof b!=="object"){assert.equal(a,b,path);exact++;return;}
 assert.ok(a!==null&&typeof a==="object"&&Array.isArray(a)===Array.isArray(b),path);assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),path+" keys");
 for(const k of Object.keys(b))check(a[k],b[k],Array.isArray(b)?path+"["+k+"]":path+"."+k);
}
for(const x of expected.rows)check(map.get(key(x)),x,"row "+key(x));
check(summary(rows),expected.summary,"summary");
if(stop==="D016"&&mode==="original"&&tie==="wait"){
 const old=new Map(read("../scoring-residual-counterexamples/original-wait.json").rows.filter(x=>x.method==="role50").map(x=>[key({...x,stop:"D016"}),x]));
 let refChecks=0;for(const x of rows){const y=old.get(key(x));assert.ok(y);for(const [a,b] of [[x.utilityA,y.utilityA],[x.strict,y.strict[3]],[x.gap,Math.max(...y.gap)],[x.defense,Math.max(...y.defense.flatMap(d=>[d.lossA,d.lossB]))],[x.innings,y.innings],[x.extraProbability,y.extraProbability]]){check(a,b,"reference");refChecks++;}}
 assert.equal(refChecks,288);assert.equal(expected.referenceChecks,288);
}
console.log(JSON.stringify({node:process.version,stop,mode,tie,conditions:48,forwardChecks:96,swapChecks:48,restrictedValues:tie==="wait"?1536:0,numeric,exact,classified,tolerance:tol}));
