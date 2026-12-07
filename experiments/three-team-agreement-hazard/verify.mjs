import {readFileSync} from "node:fs";
import {deterministic} from "../three-team-agreement-strategy/solve.mjs";
import {limits} from "../three-team-agreement-reachability/solve.mjs";
import {modes,key,compare} from "./grid.mjs";
export function verify(row){
 if(!modes.includes(row.mode)||![13,16,19].includes(row.B)||row.status!=="verified")throw Error("invalid or unresolved hazard result");
 const saved=JSON.parse(readFileSync(new URL((row.B===13?"":"B"+row.B+"-")+row.mode+".json",import.meta.url),"utf8")).rows;
 const expected=saved.find(x=>key(x)===key(row));
 if(!expected)throw Error("missing reference");
 compare(deterministic(row),expected);
 if(!Number.isFinite(row.elapsedMs)||row.elapsedMs<0||row.elapsedMs>limits.ms+1000||!Number.isFinite(row.maxRssMiB)||row.maxRssMiB<0||row.maxRssMiB>=limits.rssMiB)throw Error("resource monitor");
 return {B:row.B,mode:row.mode,model:row.model,share:row.share,selection:row.selection,elapsedMs:row.elapsedMs,maxRssMiB:row.maxRssMiB};
}
