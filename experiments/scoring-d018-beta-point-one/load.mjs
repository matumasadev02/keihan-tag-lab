import {readFileSync} from "node:fs";
import {runBeta,batchIds} from "./compare.mjs";
export function load(id){
 if(!batchIds.includes(id))throw Error("invalid batch");
 const path=id==="basic"?"../scoring-d018-score-functions/results.json":"../scoring-d018-score-sensitivity/"+id+".json";
 return runBeta(id,JSON.parse(readFileSync(new URL(path,import.meta.url),"utf8")).rows);
}
