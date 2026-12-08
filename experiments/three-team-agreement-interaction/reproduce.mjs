import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {readFileSync} from "node:fs";
import {cases,validate} from "./grid.mjs";
import {key,compare} from "../three-team-agreement-hazard/grid.mjs";
import {deterministic} from "../three-team-agreement-strategy/solve.mjs";
import {limits} from "../three-team-agreement-reachability/solve.mjs";
const args=process.argv.slice(2);if(args.length>1||args.length===1&&!["13","16","19"].includes(args[0]))throw Error("usage: node reproduce.mjs [13|16|19]");
let verified=0;for(const B of args.length?[Number(args[0])]:[13,16,19]){
 const rows=JSON.parse(readFileSync(new URL("B"+B+".json",import.meta.url),"utf8")).rows;validate(rows,B);
 for(const c of cases(B)){
 const p=spawnSync(process.execPath,[fileURLToPath(new URL("../three-team-agreement-strategy/run.mjs",import.meta.url)),String(B),c.model,String(c.share),c.selection,"--interaction="+c.mode+","+c.bonus],{encoding:"utf8",timeout:620000,maxBuffer:4*1024*1024});
 if(p.error||p.status!==0)throw Error("runner "+p.stderr);const r=JSON.parse(p.stdout);compare(deterministic(r),rows.find(x=>key(x)===key(c)));
 if(!Number.isFinite(r.elapsedMs)||r.elapsedMs<0||r.elapsedMs>limits.ms+1000||!Number.isFinite(r.maxRssMiB)||r.maxRssMiB<0||r.maxRssMiB>=limits.rssMiB)throw Error("monitor");verified++;
 }}console.log(JSON.stringify({verified}));
