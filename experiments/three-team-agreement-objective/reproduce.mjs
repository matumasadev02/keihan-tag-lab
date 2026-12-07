import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {objectives,cases} from "./grid.mjs";
import {verify} from "./verify.mjs";
const args=process.argv.slice(2);
const B=args[0]==="--B16"||args[0]==="--B19"?Number(args.shift().slice(3)):13;
if(args.length>1||args.length===1&&!objectives.includes(args[0]))throw Error("usage: node reproduce.mjs [--B16|--B19] [roleWin|sumRank|sumWin]");
const runner=fileURLToPath(new URL("../three-team-agreement-strategy/run.mjs",import.meta.url));
let count=0;
for(const objective of args.length?args:objectives)for(const c of cases(objective,B)){
 const child=spawnSync(process.execPath,[runner,String(c.B),c.model,String(c.share),c.selection,"--objective="+c.objective],{encoding:"utf8",timeout:620000,maxBuffer:4*1024*1024});
 if(child.error||child.status!==0)throw Error("runner failed: "+JSON.stringify(c)+" "+(child.error??child.stderr));
 console.log(JSON.stringify(verify(JSON.parse(child.stdout))));count++;
}
console.log(JSON.stringify({verified:count}));
