import {run,compareBaseline,batches} from "./compare.mjs";
import {readFileSync} from "node:fs";
const id=process.argv[2]??"commonMiss";
const result=run(id);
if(!batches[id].high){
 const baseline=JSON.parse(readFileSync(new URL("../scoring-d018-score-functions/results.json",import.meta.url),"utf8"));
 result.baselineComparison=compareBaseline(result.rows,baseline.rows);
}
console.log(JSON.stringify(result,null,2));
