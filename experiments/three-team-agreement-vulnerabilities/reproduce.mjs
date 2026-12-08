import {cases,evaluateLocal} from "./measure.mjs";
import {readFileSync} from "node:fs";
import {compare,key} from "../three-team-agreement-hazard/grid.mjs";
const args=process.argv.slice(2);if(args.length>1||args.length===1&&!["13","19"].includes(args[0]))throw Error("usage: reproduce.mjs [13|19]");const B=Number(args[0]??13);
const rows=JSON.parse(readFileSync(new URL("B"+B+".json",import.meta.url),"utf8")).rows;
for(const c of cases(B)){const r=evaluateLocal(c,{rss:()=>process.memoryUsage().rss/1048576});compare(r,rows.find(x=>key(x.config)===key(c)));}
console.log(JSON.stringify({verified:rows.length}));
