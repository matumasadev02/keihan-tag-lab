import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {profiles,runBalanceCase} from './long-balance.mjs';
export const configs=[{id:'reference',options:{}},...[10000,20000,50000].map(maxPredictionStates=>({id:'aggregate-'+maxPredictionStates,options:{aggregatePredictionContext:true,maxPredictionStates}}))];
export const cases=[2,3].flatMap(teamCount=>[100056,100057].flatMap(seed=>configs.map(c=>({id:teamCount+'-'+seed+'-'+c.id,teamCount,seed,config:c.id,options:c.options}))));
const protocolHash=createHash('sha256').update(JSON.stringify({schema:'phase5-budget-full-v1',cases,profile:'reference',encounter:'verified'})).digest('hex');
function origin(){
 const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
 if(process.version!=='v22.14.0'||git('status','--porcelain','--untracked-files=no'))throw Error('Node 22.14.0 and clean tracked checkout required');
 return {commit:git('rev-parse','HEAD'),node:process.version,platform:process.platform,arch:process.arch,protocolHash};
}
function check(r,c,o){
 if(r.schema!=='phase5-budget-case-v1'||JSON.stringify(r.origin)!==JSON.stringify(o)||r.id!==c.id||r.row?.teamCount!==c.teamCount||r.row?.seed!==c.seed||r.row?.profile!=='reference'||r.row?.mode!=='avoidance'||r.row?.encounter!=='verified')throw Error('case or provenance mismatch');
 return r;
}
function execute(c){
 const o=origin(),profile=profiles.find(p=>p.id==='reference');
 const row=runBalanceCase({profile,mode:'avoidance',teamCount:c.teamCount,seed:c.seed,predictionOptions:c.options});
 const {audit,...metrics}=row;
 return {schema:'phase5-budget-case-v1',origin:o,id:c.id,row:metrics};
}
export function summarize(records){
 const map=new Map(records.map(r=>[r.id,r.row]));
 if(map.size!==records.length||records.some(r=>!cases.some(c=>c.id===r.id)))throw Error('duplicate or unexpected case');
 const rows=[];
 for(const config of configs)for(const teamCount of [2,3]){
   const selected=cases.filter(c=>c.config===config.id&&c.teamCount===teamCount).map(c=>map.get(c.id)).filter(Boolean);
   const normal=selected.filter(r=>r.metrics.issued.state==='normal');
   const sum=fn=>selected.reduce((n,r)=>n+fn(r),0);
   const needed=sum(r=>(r.reasons['public-hunter-avoidance']??0)+(r.reasons['prediction-unavailable']??0));
   const exhausted=sum(r=>r.failures['budget-exhausted']??0);
   rows.push({config:config.id,teamCount,received:selected.length,normal:normal.length,needed,exhausted,rate:needed?exhausted/needed:null,
    issued:normal.reduce((n,r)=>n+r.metrics.issued.value,0),achieved:normal.reduce((n,r)=>n+r.metrics.achieved.value,0),
    survival:normal.reduce((n,r)=>n+r.metrics.survival.value,0),captures:normal.reduce((n,r)=>n+r.metrics.captures.value,0),
    elapsedMs:sum(r=>r.measurements.elapsedMs),work:sum(r=>r.forecastWork),
    maxCaseRssKiB:selected.length?Math.max(...selected.map(r=>r.measurements.processMaxRssKiB)):null});
 }
 // Provisional selection only: all 16 cases, both strata normal, measured
 // budget-rate <=5%, no aggregate mission/survival regression versus reference.
 const complete=map.size===cases.length;
 const candidate=complete&&configs.slice(1).find(c=>[2,3].every(teamCount=>{
   const a=rows.find(r=>r.config===c.id&&r.teamCount===teamCount),b=rows.find(r=>r.config==='reference'&&r.teamCount===teamCount);
   return a.normal===2&&b.normal===2&&a.rate!==null&&a.rate<=.05&&a.achieved>=b.achieved&&a.survival>=b.survival&&a.captures<=b.captures;
 }));
 return {schema:'phase5-budget-summary-v1',complete,received:map.size,expected:cases.length,rows,provisionalCandidate:candidate?candidate.id:null,requiresReviewedProtocolChange:true};
}
function readAll(out,o){
 return cases.filter(c=>existsSync(join(out,c.id+'.json'))).map(c=>check(JSON.parse(readFileSync(join(out,c.id+'.json'),'utf8')),c,o));
}
function run(out){
 const o=origin();mkdirSync(out,{recursive:true});
 for(const c of cases){
   const path=join(out,c.id+'.json');
   if(existsSync(path)){check(JSON.parse(readFileSync(path,'utf8')),c,o);continue;}
   const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'case',c.id],{encoding:'utf8',maxBuffer:16*1024*1024,timeout:300000});
   if(child.status!==0||child.error)throw Error('case failed '+c.id+' '+(child.error??child.stderr));
   const record=check(JSON.parse(child.stdout),c,o),tmp=path+'.'+process.pid+'.tmp';
   writeFileSync(tmp,JSON.stringify(record)+'\n',{flag:'wx'});renameSync(tmp,path);
 }
 return {origin:o,...summarize(readAll(out,o))};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [cmd,arg]=process.argv.slice(2);
 let r;
 if(cmd==='plan')r={protocolHash,cases};
 else if(cmd==='case'){const c=cases.find(c=>c.id===arg);if(!c)throw Error('case id');r=execute(c);}
 else if(cmd==='run'&&arg)r=run(arg);
 else if(cmd==='collect'&&arg){const o=origin();r={origin:o,...summarize(readAll(arg,o))};}
 else throw Error('usage: prediction-budget-batch.mjs plan | run DIR | collect DIR');
 console.log(JSON.stringify(r,null,2));
}
