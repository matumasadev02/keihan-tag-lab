import {runLong,project,summarize} from "./compare.mjs";
const B=Number(process.argv[2]??22),stop=process.argv[3]??"paired",mode=process.argv[4]??"original",tie=process.argv[5]??"wait",flag=process.argv[6]??(tie==="wait"?"on":"off");
if(!["on","off"].includes(flag))throw Error("invalid defense flag");
const rows=runLong(B,stop,mode,tie,flag==="on").map(x=>project(x,stop));
console.log(JSON.stringify({B,stop,mode,tie,defense:flag==="on",summary:summarize(rows),rows},null,2));
