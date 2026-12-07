import {readFileSync} from "node:fs";
import {deterministic} from "../three-team-agreement-strategy/solve.mjs";
import {compare,key} from "../three-team-agreement-hazard/grid.mjs";
import {limits} from "../three-team-agreement-reachability/solve.mjs";
import {bonuses} from "./grid.mjs";
export function verify(row){
 if(![13,16,19].includes(row.B)||!bonuses.includes(row.bonus)||row.mode!=="asymmetric"||row.status!=="verified")throw Error("invalid bonus result");
 const saved=JSON.parse(readFileSync(new URL("B"+row.B+"-bonus"+row.bonus+".json",import.meta.url),"utf8")).rows;
 const expected=saved.find(x=>key(x)===key(row));if(!expected)throw Error("missing reference");
 compare(deterministic(row),expected);
 if(!Number.isFinite(row.elapsedMs)||row.elapsedMs<0||row.elapsedMs>limits.ms+1000||!Number.isFinite(row.maxRssMiB)||row.maxRssMiB<0||row.maxRssMiB>=limits.rssMiB)throw Error("resource monitor");
 return {B:row.B,bonus:row.bonus,model:row.model,share:row.share,selection:row.selection,elapsedMs:row.elapsedMs,maxRssMiB:row.maxRssMiB};
}
