import {cases,evaluate,deterministic} from "./solve.mjs";
import {readFileSync} from "node:fs";
import {compare} from "../three-team-agreement-hazard/grid.mjs";
import {key,validate} from "./grid.mjs";
const args=process.argv.slice(2);if(args.length>1||args.length===1&&!/^(?:[0-9]|1[0-9]|2[0-3])$/.test(args[0]))throw Error("usage: node reproduce.mjs [0..23]");
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows,rows=read("B13.json");validate(rows,read("B13-reach.json"),read("../three-team-agreement-strategy/B13.json"));
const cs=cases(),indices=args.length?[Number(args[0])]:cs.map((_,i)=>i);for(const i of indices){const r=evaluate(cs[i],{rss:()=>process.memoryUsage().rss/1048576});compare(deterministic(r),rows.find(x=>key(x)===key(cs[i])));console.log(JSON.stringify({i,status:r.status,elapsedMs:r.elapsedMs,maxRssMiB:r.maxRssMiB,workEdges:r.workEdges}));}
