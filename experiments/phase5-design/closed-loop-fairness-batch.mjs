import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync,existsSync,readFileSync,writeFileSync,renameSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {planGroups,runGroup,summarize} from './closed-loop-fairness.mjs';
export const plan=planGroups();
export const groupSchema='phase5-closed-loop-fairness-group-v1';
export const protocolHash=createHash('sha256').update(JSON.stringify({schema:'phase5-closed-loop-fairness-v1',plan,mission:{offsets:[1,600],windows:[300,600],catalogues:['fixed','expanded'],difficulty:500,publication:[1,300,600,900,1200,1500],maxCatalogueNodes:50000,maxMetricNodes:50000},prediction:{aggregatePredictionContext:true,maxPredictionStates:20000},runnerMode:'public-greedy',finalLocked:true})).digest('hex');
function origin(){
 const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
 if(process.version!=='v22.14.0'||git('status','--porcelain','--untracked-files=no'))throw Error('Node 22.14.0 and clean tracked checkout required');
 return {commit:git('rev-parse','HEAD'),protocolHash,node:process.version,platform:process.platform,arch:process.arch};
}
export function check(record,g,o){
 if(record.schema!==groupSchema||JSON.stringify(record.origin)!==JSON.stringify(o)||JSON.stringify(record.group)!==JSON.stringify(g)||!Array.isArray(record.rows)||record.rows.length!==g.conditions.length||
 record.rows.some((r,i)=>JSON.stringify(r.condition)!==JSON.stringify(g.conditions[i])||typeof r.normal!=='boolean'))throw Error('group or provenance mismatch');
 return record;
}
function read(out,g,o){return check(JSON.parse(readFileSync(join(out,g.id+'.json'),'utf8')),g,o);}
// Production defaults retain strict origin and actual simulation. Tests pass a
// controlled origin and already computed real rows to exercise the same I/O path.
export function run(out,id,{getOrigin=origin,execute=runGroup}={}){
 const g=plan.find(g=>g.id===id);if(!g)throw Error('unknown development group');
 const o=getOrigin();mkdirSync(out,{recursive:true});
 const file=join(out,g.id+'.json');
 if(existsSync(file))return read(out,g,o);
 const r=check({schema:groupSchema,origin:o,group:g,rows:execute(g)},g,o);
 const tmp=file+'.'+process.pid+'.tmp';writeFileSync(tmp,JSON.stringify(r)+'\n',{flag:'wx'});renameSync(tmp,file);return r;
}
export function collect(out,{getOrigin=origin}={}){
 const o=getOrigin(),known=new Set(plan.map(g=>g.id+'.json'));
 for(const f of readdirSync(out))if(f.endsWith('.json')&&!known.has(f))throw Error('unexpected result file '+f);
 const records=plan.filter(g=>existsSync(join(out,g.id+'.json'))).map(g=>read(out,g,o));
 return {schema:'phase5-closed-loop-fairness-collection-v1',origin:o,missing:plan.filter(g=>!existsSync(join(out,g.id+'.json'))).map(g=>g.id),summary:summarize(records),records};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [cmd,out,id]=process.argv.slice(2);
 let r;if(cmd==='plan')r={protocolHash,finalLocked:true,groups:plan,expectedMatches:plan.reduce((n,g)=>n+g.conditions.length,0)};
 else if(cmd==='run'&&out&&id)r=run(out,id);
 else if(cmd==='collect'&&out)r=collect(out);
 else throw Error('usage: closed-loop-fairness-batch.mjs plan | run DIR GROUP | collect DIR');
 console.log(JSON.stringify(r));
}
