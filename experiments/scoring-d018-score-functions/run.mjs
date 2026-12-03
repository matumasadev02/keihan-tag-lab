import {run,summarize,fixedLogs,fixedSummary} from "./compare.mjs";
const mode=process.argv[2]??"original",tie=process.argv[3]??"wait",flag=process.argv[4]??(tie==="wait"?"on":"off");
if(!["on","off"].includes(flag))throw Error("invalid defense flag");
const defense=flag==="on";
const rows=run(mode,tie,defense);
console.log(JSON.stringify({mode,tie,defense,summary:summarize(rows),fixed:fixedSummary(fixedLogs()),rows},null,2));
