import {runGrid} from "./solve.mjs";
const mode=process.argv[2]??"original",tie=process.argv[3]??"wait",flag=process.argv[4]??"off";
if(!["on","off"].includes(flag))throw Error("invalid defense flag");
console.log(JSON.stringify({mode,tie,defense:flag==="on",rows:runGrid(mode,tie,flag==="on")},null,2));
