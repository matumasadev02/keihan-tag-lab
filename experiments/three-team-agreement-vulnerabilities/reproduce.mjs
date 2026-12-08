import {cases,evaluateLocal} from "./measure.mjs";
import {readFileSync} from "node:fs";
import {compare,key} from "../three-team-agreement-hazard/grid.mjs";
const rows=JSON.parse(readFileSync(new URL("B13.json",import.meta.url),"utf8")).rows;
for(const c of cases()){const r=evaluateLocal(c,{rss:()=>process.memoryUsage().rss/1048576});compare(r,rows.find(x=>key(x.config)===key(c)));}
console.log(JSON.stringify({verified:rows.length}));
