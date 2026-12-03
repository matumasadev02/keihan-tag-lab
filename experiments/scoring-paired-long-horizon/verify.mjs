import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {longGrid,runLong,project,summarize} from "./compare.mjs";
const B=Number(process.argv[2]),stop=process.argv[3],mode=process.argv[4],tie=process.argv[5];
if(![22,24,26].includes(B)||!["D016","paired"].includes(stop)||![["original","wait"],["commonMiss","wait"],["commonWait","wait"],["original","withdraw"]].some(([m,t])=>m===mode&&t===tie)||(stop==="D016"&&(mode!=="original"||tie!=="wait")))throw Error("invalid saved variant");
const defense=tie==="wait";
const expected=JSON.parse(readFileSync(new URL(`./${B}-${stop}-${mode}-${tie}.json`,import.meta.url),"utf8"));
assert.equal(expected.B,B);assert.equal(expected.stop,stop);assert.equal(expected.mode,mode);assert.equal(expected.tie,tie);assert.equal(expected.defense,defense);
const rows=runLong(B,stop,mode,tie,defense).map(x=>project(x,stop));
const key=x=>[x.p,x.a,x.B,x.model,x.kernel,x.method,x.stop,x.nearMode,x.tie].join("|");
const map=new Map(rows.map(x=>[key(x),x]));
const count=B===26?4:16;
assert.equal(longGrid(B).length,count);assert.equal(rows.length,count);assert.equal(map.size,count);assert.equal(expected.rows.length,count);assert.equal(new Set(expected.rows.map(key)).size,count);
let numeric=0,exact=0,classified=0;
const tol=1e-10,eps=1e-9,sign=x=>x>eps?1:x< -eps?-1:0;
function check(a,b,path){
 if(typeof b==="number"){assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol,path+" "+a+" vs "+b);numeric++;if(/(?:strict|gap|defense|oddTerminalMass)$/i.test(path)){assert.equal(sign(a),sign(b),path+" classification");classified++;}return;}
 if(b===null||typeof b!=="object"){assert.equal(a,b,path);exact++;return;}
 assert.ok(a!==null&&typeof a==="object"&&Array.isArray(a)===Array.isArray(b),path);assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),path+" keys");
 for(const k of Object.keys(b))check(a[k],b[k],Array.isArray(b)?path+"["+k+"]":path+"."+k);
}
for(const x of expected.rows){assert.ok(map.has(key(x)));check(map.get(key(x)),x,"row "+key(x));}
check(summarize(rows),expected.summary,"summary");
console.log(JSON.stringify({node:process.version,B,stop,mode,tie,conditions:count,forwardChecks:2*count,swapChecks:count,restrictedValues:defense?32*count:0,numeric,exact,classified,tolerance:tol}));
