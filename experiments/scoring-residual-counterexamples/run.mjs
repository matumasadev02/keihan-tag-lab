import {runResidual,summarize} from "./compare.mjs";
const mode=process.argv[2]??"original",tie=process.argv[3]??"wait";
const rows=runResidual(mode,tie);
console.log(JSON.stringify({mode,tie,groups:summarize(rows),rows},null,2));
