import {execFileSync,spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {arch,platform,release,cpus,availableParallelism} from 'node:os';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
const digest=value=>createHash('sha256').update(JSON.stringify(value),'utf8').digest('hex');
import {defaultBoardScenarios} from './run-batch.mjs';
import {resumeBoardBatch} from './run-checkpoint.mjs';

function scenariosForShard(shard,defaultBoardScenarios){
 if(!Number.isInteger(shard)||shard<0||shard>=10)throw Error("invalid shard");
 const scenarios=defaultBoardScenarios(50).map(s=>({...s,seed:s.seed+50*shard}));
 if(scenarios.length!==100||new Set(scenarios.map(s=>JSON.stringify([s.teamCount,s.seed]))).size!==100)throw Error("invalid scenarios");
 return scenarios;
}

function inspectBatch(batch,scenarios,expectedReused,expectedNew,head,digest){
 if(batch.kind!==(expectedReused+expectedNew===100?"complete":"partial")||batch.reused!==expectedReused||batch.executed!==expectedNew||
  batch.failures.length!==0||batch.config.codeVersion!==head||JSON.stringify(batch.config.scenarios)!==JSON.stringify(scenarios)||
  batch.rows.length!==expectedReused+expectedNew)throw Error("unexpected checkpoint result");
 const kinds={},reasons={};let moveCount=0;
 for(const [i,row] of batch.rows.entries()){
  const s=scenarios[i],m=row.match,r=m.result;
  if(row.index!==i||row.kind!=="result"||m.scenario.seed!==s.seed||m.scenario.teamCount!==s.teamCount||m.scenario.encounter!==s.encounter||m.manifest.movementAuditVersion!==1)throw Error("scenario or audit mismatch");
  if(!Array.isArray(r.resourceLedger)||r.resourceLedger.some(e=>e.charge!==0))throw Error("nonzero or missing ledger");
  moveCount+=r.resourceLedger.length;kinds[r.kind]=(kinds[r.kind]??0)+1;
  for(const inn of r.innings)reasons[inn.reason]=(reasons[inn.reason]??0)+1;
 }
 return {inputHash:batch.inputHash,rowsHash:digest(batch.rows),prefix30Hash:batch.rows.length>=30?digest(batch.rows.slice(0,30)):null,count:batch.rows.length,reused:batch.reused,executed:batch.executed,kinds,reasons,moveCount};
}

function selfTest(defaultBoardScenarios){
 const all=Array.from({length:10},(_,i)=>scenariosForShard(i,defaultBoardScenarios)).flat();
 if(all.length!==1000||new Set(all.map(s=>JSON.stringify([s.teamCount,s.seed]))).size!==1000||all.some(s=>s.seed<0||s.seed>499||s.encounter!==["verified","denied","unknown","verified","denied"][s.seed%5]))throw Error("shard partition");
 const scenarios=scenariosForShard(0,defaultBoardScenarios),head="a".repeat(40);
 const rows=scenarios.map((s,index)=>({index,kind:"result",match:{scenario:s,manifest:{movementAuditVersion:1},result:{kind:"normal",innings:[{reason:"cap"}],resourceLedger:[]}}}));
 const batch={kind:"complete",reused:0,executed:100,failures:[],config:{codeVersion:head,scenarios},rows,inputHash:"stub"};
 const m=inspectBatch(batch,scenarios,0,100,head,x=>JSON.stringify(x).length);
 if(m.count!==100||m.kinds.normal!==100||m.reasons.cap!==100)throw Error("summary");
 let reject=false;try{inspectBatch({...batch,rows:[...rows.slice(0,99),rows[0]]},scenarios,0,100,head,x=>JSON.stringify(x).length)}catch{reject=true;}if(!reject)throw Error("duplicate accepted");
 return {tests:3,passed:3};
}

const cwd=fileURLToPath(new URL('../../..',import.meta.url));
const git=args=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
const args=process.argv.slice(2);
if(args[0]==='--self-test'&&args.length===1){console.log(JSON.stringify(selfTest(defaultBoardScenarios)));process.exit(0);}
if(process.versions.node.split('.')[0]!=='22')throw Error('Node.js 22 required for comparable local benchmark');
const head=git(['rev-parse','HEAD']);
if(git(['status','--porcelain']))throw Error('clean worktree required');
if(args[0]==='--child'){
 const [_,directory,w,shards,reused,maxNew,expectedHead,...extra]=args;
 if(extra.length||!directory||!['0','1','2','3'].includes(w)||!['1','10'].includes(shards)||!['0','30'].includes(reused)||!['30','70','100'].includes(maxNew)||expectedHead!==head)throw Error('child arguments');
 const start=performance.now(),cpu=process.cpuUsage(),summaries=[];
 for(let shard=0;shard<Number(shards);shard++){
  const scenarios=scenariosForShard(shard,defaultBoardScenarios);
  const batch=await resumeBoardBatch({codeVersion:head,scenarios},{directory,workers:Number(w),maxNew:Number(maxNew)});
  summaries.push({shard,...inspectBatch(batch,scenarios,Number(reused),Number(maxNew),head,digest)});
 }
 const usage=process.cpuUsage(cpu);
 console.log(JSON.stringify({head,workers:Number(w),summaries,wallSeconds:(performance.now()-start)/1000,userCpuSeconds:usage.user/1e6,systemCpuSeconds:usage.system/1e6,peakRssKiB:process.resourceUsage().maxRSS}));
 process.exit(0);
}
if(args.length!==1)throw Error('usage: node benchmark-1000.mjs <new-output-directory|--self-test>');
const output=resolve(args[0]);mkdirSync(output);
const invoke=(label,workers,shards,reused,maxNew,directory=join(output,label+'-checkpoints'))=>{
 const start=performance.now(),child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--child',directory,String(workers),String(shards),String(reused),String(maxNew),head],{cwd,encoding:'utf8',maxBuffer:4*1024*1024});
 const processWallSeconds=(performance.now()-start)/1000;
 writeFileSync(join(output,label+'.stdout.json'),child.stdout??'',{flag:'wx'});
 writeFileSync(join(output,label+'.stderr.txt'),child.stderr??'',{flag:'wx'});
 if(child.status!==0||child.error)throw Error(label+' failed: '+(child.error?.message??child.status));
 return {...JSON.parse(child.stdout),processWallSeconds};
};
const serial=invoke('serial',0,10,0,100),one=invoke('worker-1',1,10,0,100),three=invoke('worker-3',3,10,0,100);
const identity=r=>r.summaries.map(s=>[s.shard,s.inputHash,s.rowsHash,s.count]);
if(JSON.stringify(identity(serial))!==JSON.stringify(identity(one))||JSON.stringify(identity(serial))!==JSON.stringify(identity(three)))throw Error('parallel result mismatch');
const checkpoint=join(output,'resume-checkpoints');
const first=invoke('resume-first',2,1,0,30,checkpoint),resumed=invoke('resume-final',3,1,30,70,checkpoint);
if(first.summaries[0].inputHash!==serial.summaries[0].inputHash||first.summaries[0].rowsHash!==serial.summaries[0].prefix30Hash||
 resumed.summaries[0].rowsHash!==serial.summaries[0].rowsHash||resumed.summaries[0].inputHash!==serial.summaries[0].inputHash)throw Error('resume mismatch');
if(git(['rev-parse','HEAD'])!==head||git(['status','--porcelain']))throw Error('worktree changed');
const report={head,node:process.version,environment:{platform:platform(),arch:arch(),release:release(),cpu:cpus()[0]?.model,logicalCpu:cpus().length,availableParallelism:availableParallelism()},matchesPerMode:1000,completedExecutions:3100,executionFailures:0,serial,one,three,first,resumed,parallelEfficiency:{one:serial.processWallSeconds/one.processWallSeconds,three:serial.processWallSeconds/three.processWallSeconds/3},note:'single measurement per mode, P01 only; checkpoint files are retained'};
writeFileSync(join(output,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(report,null,2));
