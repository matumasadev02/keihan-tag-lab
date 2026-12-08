import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {loadGraph} from "../../scripts/validate-graph.mjs";
import {generatePeriodicSchedule} from "../../engine/routing/periodic-schedule.mjs";
import {restrictScenario} from "../routing-e3b/restrict.mjs";
import {compareAccessBatch} from "./compare-batch.mjs";
const root=new URL("../../",import.meta.url),dir=new URL("./",import.meta.url),read=p=>JSON.parse(readFileSync(p,"utf8"));
const args=process.argv.slice(2),name=args[0]??"RHK";
if(args.length>1||!["RHK","ALL"].includes(name))throw Error("usage: node verify-degree2.mjs RHK|ALL");
const saved=read(new URL("degree2-"+name.toLowerCase()+".json",dir));
for(const [path,expected] of Object.entries(saved.sourceBlobs)){
 const bytes=Buffer.from(readFileSync(new URL(path,root),"utf8").replace(/\r\n/g,"\n"),"utf8");
 if(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")!==expected)throw Error("blob mismatch "+path);
}
const graph=loadGraph(),adj=new Map(graph.stations.map(s=>[s.id,new Set()]));
for(const e of [...graph.railEdges,...graph.walkEdges]){adj.get(e.fromStationId).add(e.toStationId);adj.get(e.toStationId).add(e.fromStationId);}
const candidates=graph.stations.filter(s=>adj.get(s.id).size===2&&!graph.walkEdges.some(e=>[e.fromStationId,e.toStationId].includes(s.id))).map(s=>s.id).sort();
const eq=(a,b,msg)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(msg)};
eq(candidates,saved.candidates,"candidate selection mismatch");
const scenario=generatePeriodicSchedule(graph,read(new URL("data/keihan-3way/hankyu-service-patterns.json",root)),saved.options);
const input=restrictScenario(scenario,read(new URL("experiments/base-mobility-candidates.json",root)),name).input;
const full=compareAccessBatch(input,candidates,saved.startTime);
eq(full,saved.full,"full mismatch");
const previous=read(new URL("full-"+name.toLowerCase()+".json",dir));
for(const old of previous.full.results)eq(full.results.find(x=>x.stationId===old.stationId),old,"prior mismatch "+old.stationId);
console.log(JSON.stringify({status:"all degree-two station comparisons reproduced",name,full},null,2));
