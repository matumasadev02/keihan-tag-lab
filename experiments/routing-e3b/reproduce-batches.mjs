// Run missing E3b cases one at a time and retain immutable per-case reports.
import assert from "node:assert/strict";
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync} from "node:fs";
import {resolve,join} from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const script=fileURLToPath(new URL("reproduce.mjs",import.meta.url));
function invoke(args){
 const p=spawnSync(process.execPath,[script,...args],{encoding:"utf8",maxBuffer:64*1024*1024,timeout:660000});
 if(p.error)throw p.error;
 assert.equal(p.status,0,p.stderr);
 return JSON.parse(p.stdout);
}
const cases=invoke(["--list"]);
assert.equal(cases.length,19);
const [dirArg,limitArg="1",...extra]=process.argv.slice(2);
assert.ok(dirArg&&!extra.length,"usage: node reproduce-batches.mjs REPORT_DIR [maxCases]");
const limit=Number(limitArg);
assert.ok(Number.isSafeInteger(limit)&&limit>=0&&limit<=19,"invalid maxCases");
const dir=resolve(dirArg);mkdirSync(dir,{recursive:true});
const base="bf3583c83990aa4f4c341abf86e74cb91a941658";
function validate(report,c){
 assert.equal(report.status,"saved aggregate reproduction passed",c.id);
 assert.equal(report.base,base,c.id);
 assert.equal(report.cases,1,c.id);assert.equal(report.pairs,3422,c.id);
 assert.equal(report.results.length,1,c.id);
 assert.equal(report.results[0].id,c.id);
 assert.equal(report.results[0].pairs,3422,c.id);
 for(const k of ["generationMs","searchMs","rssBytes"])assert.ok(Number.isFinite(report.results[0].measurement[k])&&report.results[0].measurement[k]>=0,c.id+" "+k);
 for(const k of ["node","platform","arch"])assert.ok(typeof report[k]==="string"&&report[k].length,c.id);
}
const pathFor=c=>join(dir,encodeURIComponent(c.id)+".json");
const reports=[];let executed=0;
for(const c of cases){
 const path=pathFor(c);
 if(existsSync(path)){
  const report=JSON.parse(readFileSync(path,"utf8"));validate(report,c);
  reports.push(report);continue;
 }
 if(executed>=limit)continue;
 const report=invoke([c.id]);validate(report,c);
 const temp=path+"."+process.pid+".tmp";
 writeFileSync(temp,JSON.stringify(report,null,2)+"\n",{flag:"wx"});
 // Single writer per report directory required.
 assert.ok(!existsSync(path),"report appeared during execution");
 renameSync(temp,path);reports.push(report);executed++;
 console.error("completed "+c.id);
}
const completed=reports.map(r=>r.results[0].id);
console.log(JSON.stringify({base,completed:completed.length,total:cases.length,pairs:reports.reduce((s,r)=>s+r.pairs,0),executed,missing:cases.filter(c=>!completed.includes(c.id)).map(c=>c.id),reports},null,2));
