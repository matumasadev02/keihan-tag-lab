import {cases,enumerate,deterministic} from "./reach.mjs";
import {readFileSync} from "node:fs";
import {compare} from "../three-team-agreement-hazard/grid.mjs";
const args=process.argv.slice(2);if(args.length>1||args.length===1&&!/^[0-5]$/.test(args[0]))throw Error("usage: node reproduce-reach.mjs [0..5]");
const rows=JSON.parse(readFileSync(new URL("B13-reach.json",import.meta.url),"utf8")).rows;
const indices=args.length?[Number(args[0])]:[0,1,2,3,4,5];
for(const i of indices){const r=enumerate(cases()[i],{rss:()=>process.memoryUsage().rss/1048576});compare(deterministic(r),rows[i]);console.log(JSON.stringify({i,status:r.status,elapsedMs:r.elapsedMs,maxRssMiB:r.maxRssMiB,keys:r.keys,edges:r.edges}));}
