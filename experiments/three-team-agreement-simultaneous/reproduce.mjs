import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {cases,validate} from "./grid.mjs";
import {compare,key} from "../three-team-agreement-hazard/grid.mjs";
import {deterministic} from "../three-team-agreement-strategy/solve.mjs";
import {limits} from "../three-team-agreement-reachability/solve.mjs";
const args=process.argv.slice(2);if(args.length>1||args.length===1&&!["13","16","19"].includes(args[0]))throw Error("usage: node reproduce.mjs [13|16|19]");
const read=n=>JSON.parse(readFileSync(new URL(n,import.meta.url),"utf8")).rows;
const graph=read("reachability.json"),runner=fileURLToPath(new URL("../three-team-agreement-strategy/run.mjs",import.meta.url));let verified=0,unresolved=0;
for(const B of args.length?[Number(args[0])]:[13,16,19]){
 const rows=read("B"+B+".json");validate(rows,graph,B);
 for(const c of cases(B)){
  const expected=rows.find(r=>key(r)===key(c));
  if(expected.status==="unresolved"){unresolved++;continue;}
  const child=spawnSync(process.execPath,[runner,String(B),c.model,String(c.share),c.selection,"--simultaneous=equal"],{encoding:"utf8",timeout:620000,maxBuffer:4*1024*1024});
  if(child.error||child.status!==0)throw Error("runner failed "+JSON.stringify(c));
  const row=JSON.parse(child.stdout);compare(deterministic(row),expected);
  if(!Number.isFinite(row.elapsedMs)||row.elapsedMs<0||row.elapsedMs>limits.ms+1000||!Number.isFinite(row.maxRssMiB)||row.maxRssMiB<0||row.maxRssMiB>=limits.rssMiB)throw Error("resource monitor");
  verified++;
 }
}
console.log(JSON.stringify({verified,unresolved}));
