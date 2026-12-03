import {run,summarize,fixedLogs,fixedSummary} from "./compare.mjs";
const mode=process.argv[2]??"original",tie=process.argv[3]??"wait",defense=true;
const rows=run(mode,tie,defense);
console.log(JSON.stringify({mode,tie,defense,summary:summarize(rows),fixed:fixedSummary(fixedLogs()),rows},null,2));
