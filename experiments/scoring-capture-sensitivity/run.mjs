import {readFileSync} from "node:fs";
import {runCaptureSensitivity} from "./solve.mjs";
const ref=JSON.parse(readFileSync(new URL("../scoring-incentive-isolation/results.json",import.meta.url),"utf8"));
const p=process.argv[2]===undefined?.5:Number(process.argv[2]);
const budgets=process.argv[3]===undefined?[14,18,22]:[Number(process.argv[3])];
const tie=process.argv[4]??"wait";
const result=runCaptureSensitivity(ref,tie,p,budgets);
const groups=[];
for(const method of ["sum","role50","extra25","extra0"])for(const stop of ["D016","fixed2"]){
 const a=result.rows.filter(x=>x.method===method&&x.stop===stop);
 const max=f=>Math.max(...a.map(f));
 groups.push({method,stop,conditions:a.length,maxAbsFirstEffect:max(x=>Math.abs(x.utilityA-.5)),minUtilityA:Math.min(...a.map(x=>x.utilityA)),maxUtilityA:max(x=>x.utilityA),maxAnyStrict:max(x=>x.matchProbability[3]),maxLocalGap:max(x=>Math.max(...x.maxReachedGap))});
}
console.log(JSON.stringify({...result,groups},null,2));
