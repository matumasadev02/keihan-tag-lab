import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {loadGraph} from "../../scripts/validate-graph.mjs";
import {generatePeriodicSchedule} from "../../engine/routing/periodic-schedule.mjs";
import {restrictScenario} from "../routing-e3b/restrict.mjs";
import {compareWalkCandidates} from "./compare-walks.mjs";
const root=new URL("../../",import.meta.url),dir=new URL("./",import.meta.url),read=p=>JSON.parse(readFileSync(p,"utf8"));
const [arg="0",...extra]=process.argv.slice(2);
if(!["0","25"].includes(arg)||extra.length)throw Error("usage: node verify-g9-walks.mjs 0|25");
const saved=read(new URL("g9-walk-slice-"+arg+".json",dir));
for(const [path,expected] of Object.entries(saved.sourceBlobs)){
 const bytes=Buffer.from(readFileSync(new URL(path,root),"utf8").replace(/\r\n/g,"\n"),"utf8");
 if(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")!==expected)throw Error("blob mismatch "+path);
}
const scenario=generatePeriodicSchedule(loadGraph(),read(new URL("data/keihan-3way/hankyu-service-patterns.json",root)),saved.options);
const config=read(new URL("experiments/base-mobility-candidates.json",root));
const result=compareWalkCandidates(restrictScenario(scenario,config,saved.baseline).input,restrictScenario(scenario,config,saved.expanded).input,saved.excluded,saved.startTime,saved.result.offset,saved.result.count);
if(JSON.stringify(result)!==JSON.stringify(saved.result))throw Error("walk comparison mismatch");
console.log(JSON.stringify({status:"walk slice reproduced",result},null,2));
