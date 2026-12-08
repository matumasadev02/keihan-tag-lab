import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {loadGraph} from "../../scripts/validate-graph.mjs";
import {generatePeriodicSchedule} from "../../engine/routing/periodic-schedule.mjs";
import {restrictScenario} from "../routing-e3b/restrict.mjs";
import {compareStationAccess} from "./compare.mjs";
const root=new URL("../../",import.meta.url),read=p=>JSON.parse(readFileSync(p,"utf8"));
const saved=read(new URL("summary.json",import.meta.url));
for(const [path,expected] of Object.entries(saved.sourceBlobs)){
 const bytes=Buffer.from(readFileSync(new URL(path,root),"utf8").replace(/\r\n/g,"\n"),"utf8");
 if(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")!==expected)throw Error("blob mismatch "+path);
}
const args=process.argv.slice(2);
if(args.length&&!(args.length===1&&args[0]==="--full"))throw Error("usage: node verify.mjs [--full]");
const graph=loadGraph(),hankyu=read(new URL("data/keihan-3way/hankyu-service-patterns.json",root)),config=read(new URL("experiments/base-mobility-candidates.json",root));
const scenario=generatePeriodicSchedule(graph,hankyu,saved.options),results=[];
for(const name of ["RHK","ALL"]){
 const input=restrictScenario(scenario,config,name).input;
 for(const id of saved.candidates)results.push({name,...compareStationAccess(input,id,saved.startTime,args.length?undefined:saved.origins)});
}
if(!args.length&&JSON.stringify(results)!==JSON.stringify(saved.results))throw Error("sample mismatch");
console.log(JSON.stringify({status:args.length?"unadopted full comparison":"sample reproduction passed",results},null,2));
