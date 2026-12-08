import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const root=new URL("../../",import.meta.url);
const dir="experiments/keihan-reviewed-rapid-sensitivity/";
const base="2df19a101301985e858afa2258a82183691fd2fb";
const slices=[
  {
    "offset": 0,
    "count": 10,
    "name": "board-slice-00-10.json",
    "sha": "6bc0073ad4ed4f283be39bb097bce5973f363809"
  },
  {
    "offset": 10,
    "count": 24,
    "name": "board-slice-10-24.json",
    "sha": "cf4935704ba6d315c0bc7d63b6dd8c3a0d54ca7d"
  },
  {
    "offset": 34,
    "count": 25,
    "name": "board-slice-34-25.json",
    "sha": "da39462d12440f26a971d36fb77d329c78b0e35a"
  }
];
const sourceBlobs={
  "experiments/keihan-timetable-evidence/rapid-express-provisional.json": "3b06ebbc700e5a41a830aec6ff48f1cfc85ac63f",
  "experiments/keihan-timetable-evidence/rapid-express-reviewed-evidence.json": "e1ee09bc02e6e37b94083115f129a0271b2cfbfd",
  "data/keihan-3way/stations.json": "3ea50316c987e6c33746fc77c18bd094747fb7d9",
  "data/keihan-3way/rail-edges.json": "efb6d6465d26d7877e9524a57683ff75072cc0c2",
  "data/keihan-3way/walk-edges.json": "8eb32b9a39f2e6f812efb4a2afefd2d4987bb393",
  "data/keihan-3way/hankyu-service-patterns.json": "7fe17fbc05a1968a7877ef71472e71c02483640f",
  "experiments/base-mobility-candidates.json": "a09727ffc2e552ca61414c80e6157c25d4dd7e6c",
  "engine/routing/periodic-schedule.mjs": "7e9a5e75281874e413c11130ec9abc8549f20950",
  "engine/routing/earliest-arrival.mjs": "b0ad7e161bf52232004e17490f462deb1e7835b7",
  "scripts/validate-graph.mjs": "0fdf18622626eca45aba03db137b27d134ffd2e3",
  "experiments/routing-e3b/restrict.mjs": "e9f9e62417b0cb97ec39e6f2e45c75749d890126",
  "experiments/keihan-reviewed-rapid-sensitivity/scenario.mjs": "dc6ffd51275e59b66d3dd12ceab50c3e26608bd3"
};
const expected={
  "rapid3": {
    "improved": 51,
    "worsened": 0,
    "unchanged": 3371,
    "gained": 0,
    "lost": 0,
    "minDelta": -60,
    "maxDelta": 0
  },
  "reviewed": {
    "improved": 42,
    "worsened": 16,
    "unchanged": 3364,
    "gained": 0,
    "lost": 0,
    "minDelta": -476,
    "maxDelta": 120
  }
};
const gitBlob=b=>createHash("sha1").update(Buffer.from("blob "+b.length+"\0")).update(b).digest("hex");
// Accept only exact Git bytes or the LF form of CRLF-translated UTF-8 text.
function checked(path,sha){
 const raw=readFileSync(new URL(path,root));
 if(gitBlob(raw)===sha)return raw;
 const lf=Buffer.from(raw.toString("utf8").replace(/\r\n/g,"\n"),"utf8");
 assert.equal(gitBlob(lf),sha,"fixed blob mismatch: "+path);
 return lf;
}
const data=new Map(Object.entries(sourceBlobs).map(([p,h])=>[p,checked(p,h)]));
checked(dir+"board-compare.mjs","f929f108898ce21bb98058b0aa1d65f6c57c9de4");
const json=p=>JSON.parse(data.get(p).toString("utf8"));
const graph={stations:json("data/keihan-3way/stations.json"),railEdges:json("data/keihan-3way/rail-edges.json"),walkEdges:json("data/keihan-3way/walk-edges.json")};
const inputs=[graph,json("data/keihan-3way/hankyu-service-patterns.json"),json("experiments/base-mobility-candidates.json"),json("experiments/keihan-timetable-evidence/rapid-express-provisional.json"),json("experiments/keihan-timetable-evidence/rapid-express-reviewed-evidence.json")];
const {compareBoard}=await import("./board-compare.mjs");
const args=process.argv.slice(2);
assert.ok(args.length===0||(args.length===1&&slices.some(s=>String(s.offset)===args[0])),"use no argument or one slice offset: 0, 10, 34");
const selected=args.length?slices.filter(s=>String(s.offset)===args[0]):slices;
const ids=graph.stations.map(s=>s.id).sort(),seen=new Set();
const aggregate=Object.fromEntries(["rapid3","reviewed"].map(v=>[v,{improved:0,worsened:0,unchanged:0,gained:0,lost:0,minDelta:null,maxDelta:null}]));
let next=0;
for(const s of slices){assert.equal(s.offset,next);next+=s.count;}
assert.equal(next,ids.length);
for(const s of selected){
 const saved=JSON.parse(checked(dir+s.name,s.sha).toString("utf8"));
 assert.equal(saved.base,base);
 assert.deepEqual(saved.sourceBlobs,sourceBlobs);
 const result=compareBoard(...inputs,s.offset,s.count);
 const {base:_,sourceBlobs:__,...record}=saved;
 assert.deepEqual(result,record,"slice mismatch "+s.offset);
 assert.equal(result.rows.length,s.count*(ids.length-1));
 assert.equal(result.rhkInputIdentical,true);
 assert.equal(result.nonTargetInputIdentical,true);
 for(const r of result.rows){const k=JSON.stringify([r.origin,r.destination]);assert.ok(!seen.has(k));seen.add(k);}
 for(const v of Object.keys(aggregate)){
  const a=aggregate[v],b=result.summary[v];
  for(const k of ["improved","worsened","unchanged","gained","lost"])a[k]+=b[k];
  if(b.minDelta!==null)a.minDelta=a.minDelta===null?b.minDelta:Math.min(a.minDelta,b.minDelta);
  if(b.maxDelta!==null)a.maxDelta=a.maxDelta===null?b.maxDelta:Math.max(a.maxDelta,b.maxDelta);
 }
 console.log(JSON.stringify({offset:s.offset,count:s.count,rows:result.rows.length,summary:result.summary}));
}
if(args.length===0){assert.equal(seen.size,ids.length*(ids.length-1));assert.deepEqual(aggregate,expected);}
console.log(JSON.stringify({rows:seen.size,summary:aggregate,rhkInputIdentical:true,fullBoard:args.length===0}));
