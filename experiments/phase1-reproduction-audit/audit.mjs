import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {compare,key} from "../three-team-agreement-hazard/grid.mjs";
import {deterministic} from "../three-team-agreement-strategy/solve.mjs";
import {limits} from "../three-team-agreement-reachability/solve.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8"));
const m=read("manifest.json"),args=process.argv.slice(2);
const all=m.groups.flatMap(g=>g.conditions);
if(all.length!==66||new Set(all.map(key)).size!==66)throw Error("manifest count");
for(const g of m.groups){
 const rows=read("../../"+g.reference).rows,expected=rows.filter(r=>r.model===g.id.split("-")[1]&&r.status==="verified");
 compare(g.conditions.map(key).sort(),expected.map(key).sort());
}
if(args.length!==1||args[0]!=="--list"&&!m.groups.some(g=>g.id===args[0]))throw Error("usage: node audit.mjs --list|<group>");
if(args[0]==="--list"){console.log(JSON.stringify(m.groups.map(g=>({id:g.id,count:g.conditions.length}))));}
else{
 if(process.platform!=="linux")throw Error("Linux required for external RSS monitoring");
 const g=m.groups.find(g=>g.id===args[0]),rows=read("../../"+g.reference).rows,runner=fileURLToPath(new URL("../three-team-agreement-strategy/run.mjs",import.meta.url));
 let verified=0,peak=0,elapsed=0;
 for(const c of g.conditions){
 const mode=c.simultaneous==="equal"?"--simultaneous=equal":"--objective="+c.objective;
 const p=spawnSync(process.execPath,[runner,String(c.B),c.model,String(c.share),c.selection,mode],{encoding:"utf8",timeout:620000,maxBuffer:4*1024*1024});
 if(p.error||p.status!==0)throw Error("runner failed "+key(c));
 const r=JSON.parse(p.stdout);compare(deterministic(r),rows.find(x=>key(x)===key(c)));
 if(!Number.isFinite(r.elapsedMs)||r.elapsedMs<0||r.elapsedMs>limits.ms+1000||!Number.isFinite(r.maxRssMiB)||r.maxRssMiB<0||r.maxRssMiB>=limits.rssMiB)throw Error("monitor");
 peak=Math.max(peak,r.maxRssMiB);elapsed+=r.elapsedMs;verified++;
 console.log(JSON.stringify({key:key(c),verified:true,elapsedMs:r.elapsedMs,maxRssMiB:r.maxRssMiB}));
 }
 console.log(JSON.stringify({group:g.id,verified,expected:g.conditions.length,maxRssMiB:peak,sumElapsedMs:elapsed}));
}
