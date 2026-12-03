import {runBoundary,project,summary} from "./compare.mjs";
const stop=process.argv[2]??"D016",mode=process.argv[3]??"original",tie=process.argv[4]??"wait";
const rows=runBoundary(stop,mode,tie).map(x=>project(x,stop));
console.log(JSON.stringify({stop,mode,tie,summary:summary(rows),rows},null,2));
