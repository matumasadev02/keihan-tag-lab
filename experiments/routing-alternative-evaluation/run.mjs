// Full-board experimental coverage; not an adopted routing policy.
import {readFileSync} from "node:fs";
import {performance} from "node:perf_hooks";
import {loadGraph} from "../../scripts/validate-graph.mjs";
import {generatePeriodicSchedule} from "../../engine/routing/periodic-schedule.mjs";
import {singleExclusionAlternatives} from "../../engine/routing/single-exclusion-alternatives.mjs";
import {restrictScenario} from "../routing-e3b/restrict.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8"));
const [name="RHK",startArg="3600",seedArg="20261202",offsetArg="0",countArg="58",exclusionsArg="16",...extra]=process.argv.slice(2);
if(extra.length)throw new Error("usage: node run.mjs [case startTime seed offset count maxExclusions]");
const [startTime,seed,offset,count,maxExclusions]=[startArg,seedArg,offsetArg,countArg,exclusionsArg].map(Number);
if(![startTime,seed,offset,count,maxExclusions].every(Number.isSafeInteger)||startTime<0||startTime>23400||seed<0||seed>0xffffffff||offset<0||count<1||maxExclusions<0||maxExclusions>64)throw new Error("invalid arguments");
const options={horizon:23400,firstDeparture:0,lastDeparture:23400,dwellSeconds:20,seed,buffers:{initial:0,walk:120,samePlatform:60,differentPlatform:180}};
const begin=performance.now();
const scenario=generatePeriodicSchedule(loadGraph(),read("../../data/keihan-3way/hankyu-service-patterns.json"),options);
const {input}=restrictScenario(scenario,read("../base-mobility-candidates.json"),name);
const generated=performance.now();
const ids=[...input.stations].sort();
const pairs=ids.flatMap(origin=>ids.filter(destination=>destination!==origin).map(destination=>({origin,destination})));
if(offset>=pairs.length||offset+count>pairs.length)throw new Error("pair slice out of range");
const rows=[];
for(const pair of pairs.slice(offset,offset+count)){
 const r=singleExclusionAlternatives(input,{...pair,startTime},{maxExclusions});
 const best=r.alternatives[0];
 rows.push({...pair,baselineSeconds:r.baseline?.elapsedSeconds??null,
  alternatives:r.alternatives.length,bestDelaySeconds:best?.delaySeconds??null,
  attempted:r.attempted.length,omitted:r.omitted,
  unreachableExclusions:r.attempted.filter(x=>x.arrivalTime===null).length});
}
const delays=rows.map(r=>r.bestDelaySeconds).filter(x=>x!==null).sort((a,b)=>a-b);
const q=p=>delays[Math.ceil(delays.length*p)-1]??null;
const metrics={pairs:rows.length,baselineReachable:rows.filter(r=>r.baselineSeconds!==null).length,
 alternativeReachable:delays.length,zeroDelay:delays.filter(x=>x===0).length,
 distinctAlternatives:rows.reduce((n,r)=>n+r.alternatives,0),
 attempted:rows.reduce((n,r)=>n+r.attempted,0),omitted:rows.reduce((n,r)=>n+r.omitted,0),
 unreachableExclusions:rows.reduce((n,r)=>n+r.unreachableExclusions,0),
 bestDelaySeconds:{p50:q(.5),p90:q(.9),max:delays.at(-1)??null}};
console.error(JSON.stringify({generationMs:generated-begin,searchMs:performance.now()-generated,rssBytes:process.memoryUsage().rss}));
console.log(JSON.stringify({status:"unadopted experimental comparison",name,options,startTime,maxExclusions,offset,count,totalPairs:pairs.length,metrics,rows},null,2));
