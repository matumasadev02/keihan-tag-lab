import {cases,evaluate,deterministic} from "./solve.mjs";
import {readFileSync} from "node:fs";
import {key} from "./grid.mjs";
import {validateLong} from "./long-grid.mjs";
import {compare} from "../three-team-agreement-hazard/grid.mjs";
const args=process.argv.slice(2);if(args.length>1||args.length===1&&!/^[0-7]$/.test(args[0]))throw Error("usage: node reproduce-long.mjs [0..7]");
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows,rows=read("B16.json");validateLong(rows,read("B16-reach.json"),read("../three-team-agreement-strategy/B16-M1.json"));
const cs=cases(16).filter(x=>x.model==="M1"),indices=args.length?[Number(args[0])]:cs.map((_,i)=>i);
for(const i of indices){const r=evaluate(cs[i],{rss:()=>process.memoryUsage().rss/1048576});compare(deterministic(r),rows.find(x=>key(x)===key(cs[i])));console.log(JSON.stringify({i,status:r.status,elapsedMs:r.elapsedMs,maxRssMiB:r.maxRssMiB,workEdges:r.workEdges}));}
