import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {loadGraph} from "../../scripts/validate-graph.mjs";
import {generatePeriodicSchedule} from "../../engine/routing/periodic-schedule.mjs";
import {restrictScenario} from "../routing-e3b/restrict.mjs";
import {compareAccessGroups} from "./compare-groups.mjs";
const root=new URL("../../",import.meta.url),dir=new URL("./",import.meta.url),read=p=>JSON.parse(readFileSync(p,"utf8"));
const [name="RHK",...extra]=process.argv.slice(2);
if(!["RHK","ALL"].includes(name)||extra.length)throw Error("usage: node verify-groups-phase.mjs RHK|ALL");
const saved=read(new URL("groups-phase-"+name.toLowerCase()+".json",dir));
for(const [path,expected] of Object.entries(saved.sourceBlobs)){
 const bytes=Buffer.from(readFileSync(new URL(path,root),"utf8").replace(/\r\n/g,"\n"),"utf8");
 if(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")!==expected)throw Error("blob mismatch "+path);
}
const scenario=generatePeriodicSchedule(loadGraph(),read(new URL("data/keihan-3way/hankyu-service-patterns.json",root)),saved.options);
const input=restrictScenario(scenario,read(new URL("experiments/base-mobility-candidates.json",root)),name).input;
const result=compareAccessGroups(input,saved.groups,saved.startTime);
if(JSON.stringify(result)!==JSON.stringify(saved.full))throw Error("group comparison mismatch");
console.log(JSON.stringify({status:"group comparison reproduced",name,result},null,2));
