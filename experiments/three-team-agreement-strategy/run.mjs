import {spawn} from "node:child_process";
import {readFileSync,writeSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {evaluate,configs} from "./solve.mjs";
import {limits} from "../three-team-agreement-reachability/solve.mjs";
const write=x=>writeSync(1,JSON.stringify(x)+"\n");
const rssMiB=()=>process.memoryUsage().rss/1048576;
if(process.argv[2]==="--worker"){
 const c=JSON.parse(process.argv[3]);
 const result=evaluate(c,{rss:rssMiB,onProgress:p=>write({progress:p})});
 write({result});
}else{
 const args=process.argv.slice(2),[B,model,share,selection,mode]=args;
 const c=configs([Number(B)]).find(x=>x.model===model&&x.share===Number(share)&&x.selection===selection);
 if(!c||![13,16,19].includes(c.B)||args.length!==4&&args.length!==5||mode!==undefined&&!(["low","symmetric","high"].includes(mode)||/^--interaction=(low|high),(0|2)$/.test(mode)&&selection==="wait"&&(model==="M0"&&c.share===5||model==="M1"&&c.share===0||model==="M2"&&c.share===3)||mode==="--simultaneous=equal"||[13,16,19].includes(c.B)&&["--bonus=0","--bonus=2"].includes(mode)||[13,16,19].includes(c.B)&&["--objective=roleWin","--objective=sumRank","--objective=sumWin"].includes(mode)))throw Error("usage: node run.mjs <13|16|19> <M0|M1|M2> <0|2|3|5> <pursue|wait> [low|symmetric|high|--bonus=0|--bonus=2 (bonus B13/16/19)|--objective=roleWin|--objective=sumRank|--objective=sumWin (objective B13/16/19)|--simultaneous=equal|--interaction=low,0 (R2 registered cases)]");
 if(mode?.startsWith("--bonus="))c.bonus=Number(mode.slice(8));
 else if(mode?.startsWith("--objective="))c.objective=mode.slice(12);
 else if(mode?.startsWith("--interaction=")){const [hazard,bonus]=mode.slice(14).split(",");c.mode=hazard;c.bonus=Number(bonus);}
 else if(mode==="--simultaneous=equal")c.simultaneous="equal";
 else if(mode!==undefined)c.mode=mode;
 const start=Date.now(),child=spawn(process.execPath,["--max-old-space-size=768",fileURLToPath(import.meta.url),"--worker",JSON.stringify(c)],{stdio:["ignore","pipe","pipe"]});
 let buf="",err="",last={stage:"startup",states:0,expanded:0,edges:0,terminalStates:0,workEdges:0,maxRssMiB:null},peak=null,result,reason=null,protocolError=null;
 const stop=r=>{if(!reason){reason=r;child.kill("SIGKILL");}};
 child.stdout.setEncoding("utf8");
 child.stdout.on("data",s=>{buf+=s;let k;while((k=buf.indexOf("\n"))>=0){const line=buf.slice(0,k);buf=buf.slice(k+1);try{const x=JSON.parse(line);if(x.progress){const {stage,states,expanded,edges,terminalStates,workEdges,maxRssMiB}=x.progress;last={stage,states,expanded,edges,terminalStates,workEdges,maxRssMiB};}else if(x.result)result=x.result;else throw Error("unknown worker message");}catch(e){protocolError=e;child.kill("SIGKILL");}}});
 child.stderr.setEncoding("utf8");child.stderr.on("data",s=>{err=(err+s).slice(-12000);});
 const monitor=setInterval(()=>{
  if(Date.now()-start>=limits.ms){stop("external-time");return;}
  // Linux CI exposes process RSS. On other OS the worker RSS check remains active.
  if(process.platform==="linux"&&child.pid){try{const m=readFileSync("/proc/"+child.pid+"/status","utf8").match(/^VmRSS:\s+(\d+)\s+kB/m);if(m){const v=Number(m[1])/1024;peak=Math.max(peak??0,v);if(v>=limits.rssMiB)stop("external-rss");}}catch(e){if(e.code!=="ENOENT"&&e.code!=="ESRCH"){protocolError=e;child.kill("SIGKILL");}}}
 },250);
 child.on("error",e=>{clearInterval(monitor);console.error(e);process.exitCode=1;});
 child.on("close",(code,signal)=>{
  clearInterval(monitor);if(protocolError){console.error(protocolError);process.exitCode=1;return;}
  if(!reason&&code!==0&&/heap out of memory|allocation failed.*heap/i.test(err))reason="external-heap";
  if(reason){write({...c,status:"unresolved",reason,countsAreLowerBounds:true,...last,maxRssMiB:last.maxRssMiB===null&&peak===null?null:Math.max(last.maxRssMiB??0,peak??0),elapsedMs:Date.now()-start});return;}
  if(code!==0||!result||buf.trim()){console.error("worker failed",code,signal,err);process.exitCode=1;return;}
  const maxRssMiB=result.maxRssMiB===null&&peak===null?null:Math.max(result.maxRssMiB??0,peak??0);
  write({...result,maxRssMiB,elapsedMs:Date.now()-start});
 });
}
