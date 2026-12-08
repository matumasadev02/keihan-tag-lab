import {cases,enumerate,deterministic} from "./reach.mjs";
import {readFileSync} from "node:fs";
import {compare} from "../three-team-agreement-hazard/grid.mjs";
const args=process.argv.slice(2);if(args.length<1||args.length>2||!["16","19"].includes(args[0])||args.length===2&&!/^[0-5]$/.test(args[1]))throw Error("usage: node reproduce-long-reach.mjs 16|19 [0..5]");
const B=Number(args[0]),rows=JSON.parse(readFileSync(new URL("B"+B+"-reach.json",import.meta.url),"utf8")).rows,indices=args.length===2?[Number(args[1])]:[0,1,2,3,4,5];
for(const i of indices){const r=enumerate(cases(B)[i],{rss:()=>process.memoryUsage().rss/1048576});compare(deterministic(r),rows[i]);console.log(JSON.stringify({B,i,status:r.status,keys:r.keys,edges:r.edges,elapsedMs:r.elapsedMs,maxRssMiB:r.maxRssMiB}));}
