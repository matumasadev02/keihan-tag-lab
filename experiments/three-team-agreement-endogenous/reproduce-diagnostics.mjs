import {readFileSync} from "node:fs";
import {cases,evaluate,deterministic} from "./solve.mjs";
import {key} from "./grid.mjs";
import {compare} from "../three-team-agreement-hazard/grid.mjs";
const args=process.argv.slice(2),B=args[0]==="--B16"?(args.shift(),16):13,cs=cases(B).filter(c=>B===13||c.model==="M1");if(args.length>1||args.length===1&&(!/^(0|[1-9][0-9]*)$/.test(args[0])||Number(args[0])>=cs.length))throw Error("usage: node reproduce-diagnostics.mjs [--B16] [index]");
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows,rows=read("B"+B+"-diagnostics.json"),base=read("B"+B+".json");
for(const i of args.length?[Number(args[0])]:cs.map((_,i)=>i)){const c=cs[i],r=evaluate(c,{diagnose:true,rss:()=>process.memoryUsage().rss/1048576}),{diagnostics,...rest}=deterministic(r);compare(rest,base.find(x=>key(x)===key(c)));compare(diagnostics,rows.find(x=>key(x.config)===key(c)).diagnostics);console.log(JSON.stringify({i,status:r.status,elapsedMs:r.elapsedMs,maxRssMiB:r.maxRssMiB}));}
