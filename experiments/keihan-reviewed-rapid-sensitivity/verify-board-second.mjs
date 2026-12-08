import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const root=new URL("../../",import.meta.url),dir="experiments/keihan-reviewed-rapid-sensitivity/",base="32970aed9029012b093209ab6ec7366791371f7c";
const gitBlob=b=>createHash("sha1").update(Buffer.from("blob "+b.length+"\0")).update(b).digest("hex");
function checked(path,sha){const b=readFileSync(new URL(path,root));if(gitBlob(b)===sha)return b;const lf=Buffer.from(b.toString("utf8").replace(/\r\n/g,"\n"));assert.equal(gitBlob(lf),sha,path);return lf;}
const slices=[
  {
    "offset": 0,
    "count": 10,
    "name": "board-second-00-10.json",
    "sha": "c76c15105ca25567168fa569ef0d7a92e472f29b"
  },
  {
    "offset": 10,
    "count": 24,
    "name": "board-second-10-24.json",
    "sha": "92ffcdc75686e5871a554340ad27c6d22712df96"
  },
  {
    "offset": 34,
    "count": 25,
    "name": "board-second-34-25.json",
    "sha": "4f79b701875014bcde445d512a3e54ae7cee333b"
  }
];
const first=["board-slice-00-10.json","board-slice-10-24.json","board-slice-34-25.json"],firstHashes=["6bc0073ad4ed4f283be39bb097bce5973f363809","cf4935704ba6d315c0bc7d63b6dd8c3a0d54ca7d","da39462d12440f26a971d36fb77d329c78b0e35a"];
const extreme=JSON.parse(checked(dir+"board-extremes.json","d388f1ddbb5368aa546ffc2d487b15236c354eb7"));
assert.equal(extreme.base,base);
const data=new Map(Object.entries(extreme.sourceBlobs).map(([p,h])=>[p,checked(p,h)]));
checked(dir+"board-extreme-trace.mjs","eba948d5c4aef2355ff5dc70630c1877d63af0d4");
checked(dir+"board-second-compare.mjs","43766f570e50a01193ce095ce7eac5acfc3c129f");
const json=p=>JSON.parse(data.get(p).toString("utf8"));
const inputs=[{stations:json("data/keihan-3way/stations.json"),railEdges:json("data/keihan-3way/rail-edges.json"),walkEdges:json("data/keihan-3way/walk-edges.json")},json("data/keihan-3way/hankyu-service-patterns.json"),json("experiments/base-mobility-candidates.json"),json("experiments/keihan-timetable-evidence/rapid-express-provisional.json"),json("experiments/keihan-timetable-evidence/rapid-express-reviewed-evidence.json")];
const {traceExtremes}=await import("./board-extreme-trace.mjs");
const {compareBoard}=await import("./board-second-compare.mjs");
const original=first.flatMap((p,i)=>JSON.parse(checked(dir+p,firstHashes[i])).rows);
const {base:eb,sourceBlobs:es,...er}=extreme;
assert.deepEqual(traceExtremes(...inputs,original),er);
const args=process.argv.slice(2);
assert.ok(args.length===0||(args.length===1&&slices.some(s=>String(s.offset)===args[0])));
const selected=args.length?slices.filter(s=>String(s.offset)===args[0]):slices;
const seen=new Set(),summary={rapid3:{improved:0,worsened:0,unchanged:0,gained:0,lost:0,minDelta:null,maxDelta:null},reviewed:{improved:0,worsened:0,unchanged:0,gained:0,lost:0,minDelta:null,maxDelta:null}};
let next=0;for(const s of slices){assert.equal(s.offset,next);next+=s.count;}assert.equal(next,inputs[0].stations.length);
for(const s of selected){
 const saved=JSON.parse(checked(dir+s.name,s.sha));assert.equal(saved.base,base);for(const [p,h] of Object.entries(saved.sourceBlobs))checked(p,h);
 const {base:sb,sourceBlobs:ss,...sr}=saved;const actual=compareBoard(...inputs,s.offset,s.count);assert.deepEqual(actual,sr);
 for(const r of actual.rows){const key=JSON.stringify([r.origin,r.destination]);assert.ok(!seen.has(key));seen.add(key);}
 for(const v of Object.keys(summary)){const a=summary[v],b=actual.summary[v];for(const k of ["improved","worsened","unchanged","gained","lost"])a[k]+=b[k];if(b.minDelta!==null)a.minDelta=a.minDelta===null?b.minDelta:Math.min(a.minDelta,b.minDelta);if(b.maxDelta!==null)a.maxDelta=a.maxDelta===null?b.maxDelta:Math.max(a.maxDelta,b.maxDelta);}
}
if(!args.length){assert.equal(seen.size,3422);assert.deepEqual(summary,{rapid3:{improved:13,worsened:6,unchanged:3403,gained:0,lost:0,minDelta:-60,maxDelta:873},reviewed:{improved:39,worsened:39,unchanged:3344,gained:0,lost:0,minDelta:-1147,maxDelta:933}});}
console.log(JSON.stringify({extremes:er.rows.length,rows:seen.size,summary,fullBoard:!args.length},null,2));
