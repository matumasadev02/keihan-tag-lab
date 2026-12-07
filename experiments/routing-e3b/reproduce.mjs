// Independent execution harness for the saved E3b summaries. No new model.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const root=new URL("../../",import.meta.url);
const files={
 "data/keihan-3way/stations.json":"3ea50316c987e6c33746fc77c18bd094747fb7d9",
 "data/keihan-3way/rail-edges.json":"efb6d6465d26d7877e9524a57683ff75072cc0c2",
 "data/keihan-3way/walk-edges.json":"8eb32b9a39f2e6f812efb4a2afefd2d4987bb393",
 "data/keihan-3way/hankyu-service-patterns.json":"7fe17fbc05a1968a7877ef71472e71c02483640f",
 "experiments/base-mobility-candidates.json":"a09727ffc2e552ca61414c80e6157c25d4dd7e6c",
 "scripts/validate-graph.mjs":"0fdf18622626eca45aba03db137b27d134ffd2e3",
 "engine/routing/earliest-arrival.mjs":"b0ad7e161bf52232004e17490f462deb1e7835b7",
 "engine/routing/periodic-schedule.mjs":"7e9a5e75281874e413c11130ec9abc8549f20950",
 "experiments/routing-e3b/run.mjs":"04c85623c069253bbe89707a0316e0c89771ada4",
 "experiments/routing-e3b/compare.mjs":"9c3929c65e073b0fa6726ae0e7eca9a850906b07",
 "experiments/routing-e3b/restrict.mjs":"e9f9e62417b0cb97ec39e6f2e45c75749d890126"
};
for(const [path,expected] of Object.entries(files)){
 const b=readFileSync(new URL(path,root));
 // Normalize checkout CRLF, as Git's text blobs use LF.
 const lf=Buffer.from(b.toString("utf8").replace(/\r\n/g,"\n"));
 const sha=createHash("sha1").update("blob "+lf.length+"\0").update(lf).digest("hex");
 assert.equal(sha,expected,"pinned source changed: "+path);
}
const batches=["initial","sensitivity","batch2","batch3","batch4","walk-controls","walk-limits"];
const cases=batches.flatMap(batch=>{
 const saved=JSON.parse(readFileSync(new URL("summary-"+batch+".json",import.meta.url),"utf8"));
 return saved.results.map((item,i)=>{
  const options=item.options??saved.options, summary=item.summary, name=item.name??saved.case;
  const id=batch+"/"+(item.variant??name)+"/"+i;
  const window=options.firstDeparture===0?"warm":"cold";
  assert.equal(options.firstDeparture,window==="warm"?0:summary.startTime,id);
  assert.equal(options.horizon,23400,id);assert.equal(options.lastDeparture,23400,id);
  assert.equal(options.dwellSeconds,20,id);
  assert.deepEqual([options.buffers.initial,options.buffers.walk,options.buffers.samePlatform],[0,120,60],id);
  const limits=item.limits??{};
  const args=[name,options.seed,summary.startTime,options.buffers.differentPlatform,window,item.slow?"slow":"normal"];
  if(Object.hasOwn(limits,"maxWalkStreak"))args.push(limits.maxWalkStreak);
  if(Object.hasOwn(limits,"maxWalkTotal")){
   assert.ok(Object.hasOwn(limits,"maxWalkStreak"),"unsupported CLI argument gap");
   args.push(limits.maxWalkTotal);
  }
  return {id,args:args.map(String),options,summary,limits,phases:item.phases??saved.phases,trips:item.trips,walkLinks:item.walkLinks};
 });
});
assert.equal(cases.length,19);
assert.equal(new Set(cases.map(c=>c.id)).size,19);
const selected=process.argv.slice(2);
if(selected.length===1&&selected[0]==="--list"){
 console.log(JSON.stringify(cases.map(c=>({id:c.id,args:c.args})),null,2));
}else{
 assert.ok(selected.every(id=>cases.some(c=>c.id===id)),"unknown case ID (use --list)");
 assert.equal(new Set(selected).size,selected.length,"duplicate case ID");
 const run=cases.filter(c=>!selected.length||selected.includes(c.id));
 const results=[];
 for(const c of run){
  const child=spawnSync(process.execPath,[fileURLToPath(new URL("run.mjs",import.meta.url)),...c.args],{encoding:"utf8",maxBuffer:64*1024*1024,timeout:600000});
  if(child.error)throw child.error;
  assert.equal(child.status,0,c.id+": "+child.stderr);
  const actual=JSON.parse(child.stdout);
  const {rows,...summary}=actual.comparison;
  assert.equal(actual.name,c.args[0],c.id);
  assert.equal(actual.walk,c.args[5],c.id);
  assert.deepEqual(actual.options,c.options,c.id);
  assert.deepEqual(actual.walkLimits,c.limits,c.id);
  assert.deepEqual(actual.phases,c.phases,c.id);
  assert.deepEqual(summary,c.summary,c.id);
  assert.equal(actual.restrictedTrips,c.trips,c.id);
  if(c.walkLinks!==undefined)assert.equal(actual.walkLinks,c.walkLinks,c.id);
  assert.equal(rows.length,3422,c.id);
  assert.equal(new Set(rows.map(r=>JSON.stringify([r.origin,r.destination]))).size,3422,c.id);
  for(const r of rows)assert.ok(r.m2===null||(r.m0!==null&&r.m2>=r.m0),c.id);
  const measurement=JSON.parse(child.stderr.trim());
  for(const k of ["generationMs","searchMs","rssBytes"])assert.ok(Number.isFinite(measurement[k])&&measurement[k]>=0,c.id+" "+k);
  const record={id:c.id,pairs:rows.length,measurement};
  results.push(record);console.error(JSON.stringify(record));
 }
 console.log(JSON.stringify({status:"saved aggregate reproduction passed",node:process.version,platform:process.platform,arch:process.arch,base:"bf3583c83990aa4f4c341abf86e74cb91a941658",cases:results.length,pairs:results.reduce((n,x)=>n+x.pairs,0),results},null,2));
}
