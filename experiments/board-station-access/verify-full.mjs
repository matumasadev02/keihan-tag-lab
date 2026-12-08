import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {loadGraph} from "../../scripts/validate-graph.mjs";
import {generatePeriodicSchedule} from "../../engine/routing/periodic-schedule.mjs";
import {restrictScenario} from "../routing-e3b/restrict.mjs";
import {compareStationAccess} from "./compare.mjs";
import {compareAccessBatch} from "./compare-batch.mjs";
const root=new URL("../../",import.meta.url),dir=new URL("./",import.meta.url),read=p=>JSON.parse(readFileSync(p,"utf8"));
const args=process.argv.slice(2),name=args.shift()??"RHK";
if(!["RHK","ALL"].includes(name)||args.length>1||(args.length&&args[0]!=="--direct"))throw Error("usage: node verify-full.mjs RHK|ALL [--direct]");
const saved=read(new URL("full-"+name.toLowerCase()+".json",dir)),previous=read(new URL("summary.json",dir));
for(const [path,expected] of Object.entries(saved.sourceBlobs)){
 const bytes=Buffer.from(readFileSync(new URL(path,root),"utf8").replace(/\r\n/g,"\n"),"utf8");
 if(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")!==expected)throw Error("blob mismatch "+path);
}
const scenario=generatePeriodicSchedule(loadGraph(),read(new URL("data/keihan-3way/hankyu-service-patterns.json",root)),saved.options);
const input=restrictScenario(scenario,read(new URL("experiments/base-mobility-candidates.json",root)),name).input;
const sample=compareAccessBatch(input,saved.candidates,saved.startTime,previous.origins),full=compareAccessBatch(input,saved.candidates,saved.startTime);
const check=(a,b,label)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(label)};
const strip=({witnessUnchanged,unreachableByMonotonicity,rerunPairs,...x})=>x;
check(sample,saved.sample,"sample mismatch");check(full,saved.full,"full mismatch");
for(const row of sample.results){
 const {name:ignored,...expected}=previous.results.find(x=>x.name===name&&x.stationId===row.stationId);
 check(strip(row),expected,"prior direct sample mismatch");
}
if(args.length)for(const row of full.results)check(strip(row),compareStationAccess(input,row.stationId,saved.startTime),"full direct mismatch "+row.stationId);
console.log(JSON.stringify({status:"full comparison reproduction passed",name,direct:!!args.length,full},null,2));
