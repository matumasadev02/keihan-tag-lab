import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {loadGraph} from "../../scripts/validate-graph.mjs";
import {generatePeriodicSchedule} from "../../engine/routing/periodic-schedule.mjs";
import {restrictScenario} from "../routing-e3b/restrict.mjs";
import {refineKnownStops,compareRefined} from "./refine.mjs";
const root=new URL("../../",import.meta.url),read=p=>JSON.parse(readFileSync(p,"utf8"));
if(process.argv.length!==2)throw Error("usage: node experiments/physical-stop-refinement/verify.mjs");
const saved=read(new URL("sample.json",import.meta.url));
for(const [path,expected] of Object.entries(saved.sourceBlobs)){
 const bytes=Buffer.from(readFileSync(new URL(path,root),"utf8").replace(/\r\n/g,"\n"),"utf8");
 if(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")!==expected)throw Error("blob mismatch "+path);
}
const hankyu=read(new URL("data/keihan-3way/hankyu-service-patterns.json",root)),config=read(new URL("experiments/base-mobility-candidates.json",root));
const scenario=generatePeriodicSchedule(loadGraph(),hankyu,saved.options),results=[];
for(const name of ["RHK","ALL"]){
 const q=restrictScenario(scenario,config,name),closed=refineKnownStops(scenario,q,hankyu,false),open=refineKnownStops(scenario,q,hankyu,true);
 const result=compareRefined(q.input,closed.input,open.input,saved.startTime,saved.origins);
 results.push({name,hiddenIds:closed.hiddenIds,insertedEvents:closed.insertedEvents,refinedTrips:closed.refinedTrips,result});
}
if(JSON.stringify(results)!==JSON.stringify(saved.results))throw Error("sample mismatch");
console.log(JSON.stringify({status:"physical stop sample reproduced",results},null,2));
