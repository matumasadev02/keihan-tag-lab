import {readFileSync} from "node:fs";
import {cases,evaluate,deterministic} from "./solve.mjs";
import {key} from "./grid.mjs";
import {compare} from "../three-team-agreement-hazard/grid.mjs";
const args=process.argv.slice(2);if(args.length>1||args.length===1&&!/^(?:[0-9]|1[0-9]|2[0-3])$/.test(args[0]))throw Error("usage: node reproduce-diagnostics.mjs [0..23]");
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows,rows=read("B13-diagnostics.json"),base=read("B13.json"),cs=cases();
for(const i of args.length?[Number(args[0])]:cs.map((_,i)=>i)){const c=cs[i],r=evaluate(c,{diagnose:true,rss:()=>process.memoryUsage().rss/1048576}),{diagnostics,...rest}=deterministic(r);compare(rest,base.find(x=>key(x)===key(c)));compare(diagnostics,rows.find(x=>key(x.config)===key(c)).diagnostics);console.log(JSON.stringify({i,status:r.status,elapsedMs:r.elapsedMs,maxRssMiB:r.maxRssMiB}));}
