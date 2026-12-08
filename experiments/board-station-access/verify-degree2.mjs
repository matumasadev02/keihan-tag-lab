import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {loadGraph} from "../../scripts/validate-graph.mjs";
import {generatePeriodicSchedule} from "../../engine/routing/periodic-schedule.mjs";
import {restrictScenario} from "../routing-e3b/restrict.mjs";
import {compareAccessBatch} from "./compare-batch.mjs";
import {selectDegree2Stations} from "./select-degree2.mjs";
const root=new URL("../../",import.meta.url),dir=new URL("./",import.meta.url),read=p=>JSON.parse(readFileSync(p,"utf8"));
const [name="RHK",...extra]=process.argv.slice(2);
if(!["RHK","ALL"].includes(name)||extra.length)throw Error("usage: node verify-degree2.mjs RHK|ALL");
const saved=read(new URL("degree2-all-"+name.toLowerCase()+".json",dir));
for(const [path,expected] of Object.entries(saved.sourceBlobs)){
 const bytes=Buffer.from(readFileSync(new URL(path,root),"utf8").replace(/\r\n/g,"\n"),"utf8");
 if(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")!==expected)throw Error("blob mismatch "+path);
}
const graph=loadGraph(),candidates=selectDegree2Stations(graph);
if(JSON.stringify(candidates)!==JSON.stringify(saved.candidates))throw Error("candidate mismatch");
const scenario=generatePeriodicSchedule(graph,read(new URL("data/keihan-3way/hankyu-service-patterns.json",root)),saved.options);
const input=restrictScenario(scenario,read(new URL("experiments/base-mobility-candidates.json",root)),name).input;
const result=compareAccessBatch(input,candidates,saved.startTime);
if(JSON.stringify(result)!==JSON.stringify(saved.full))throw Error("full mismatch");
console.log(JSON.stringify({status:"degree-two full comparison reproduced",name,candidates,result},null,2));
