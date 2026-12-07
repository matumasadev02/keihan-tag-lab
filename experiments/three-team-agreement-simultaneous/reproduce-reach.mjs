import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {readFileSync} from "node:fs";
import {configs,deterministic} from "../three-team-agreement-reachability/solve.mjs";
import {compare} from "../three-team-agreement-hazard/grid.mjs";
const args=process.argv.slice(2);if(args.length>1||args.length===1&&!["13","16","19"].includes(args[0]))throw Error("usage: node reproduce-reach.mjs [13|16|19]");
const rows=JSON.parse(readFileSync(new URL("reachability.json",import.meta.url),"utf8")).rows;
const runner=fileURLToPath(new URL("../three-team-agreement-reachability/run.mjs",import.meta.url));
let complete=0,unresolved=0;
for(const c of configs(args.length?[Number(args[0])]:[13,16,19])){
 const child=spawnSync(process.execPath,[runner,String(c.B),c.model,String(c.share),"--simultaneous=equal"],{encoding:"utf8",timeout:620000,maxBuffer:4*1024*1024});
 if(child.error||child.status!==0)throw Error("runner failed "+JSON.stringify(c));
 const row=JSON.parse(child.stdout),expected=rows.find(x=>x.B===c.B&&x.model===c.model&&x.share===c.share);
 if(!expected)throw Error("missing reference");compare(deterministic(row),expected);
 if(!Number.isFinite(row.elapsedMs)||!Number.isFinite(row.maxRssMiB))throw Error("monitor missing");
 if(row.status==="complete")complete++;else unresolved++;
}
console.log(JSON.stringify({complete,unresolved}));
