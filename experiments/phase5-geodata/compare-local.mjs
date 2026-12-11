// Explicit local experiment. Never executed by CI. Keep all PBFs and logs
// outside git. An extraction result is not a routing or real-safety proof.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,realpathSync,statSync,statfsSync,existsSync} from 'node:fs';
import {execFileSync,spawnSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve,join,relative,isAbsolute,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateSourceManifest,extractionArguments} from './source-manifest.mjs';
import {candidateBoundary,fileHashes,providerChecksum,outsideCheckoutOutput} from './acquire-local.mjs';
const digest=b=>createHash('sha256').update(b).digest('hex');
const env={...process.env,LC_ALL:'C'};
const utc=()=>new Date().toISOString().replace(/\.\d{3}Z$/,'Z');
export function comparisonCommands(m,{source,boundary,regional,broad,narrow}){
 if(new Set([source,boundary,regional,broad,narrow]).size!==5)throw TypeError('distinct paths required');
 const [extract,all]=extractionArguments(m,{source,boundary,regional,filtered:broad});
 const [,tagOnly]=extractionArguments(m,{source,boundary,regional,filtered:narrow});
 const core=tagOnly.slice(5).filter(s=>s!=='r/type=multipolygon');
 if(!core.length||!all.includes('r/type=multipolygon'))throw Error('unexpected filter contract');
 return {extract:extract.slice(1),broad:all.slice(1),narrow:tagOnly.slice(1).filter(s=>s!=='r/type=multipolygon'),core};
}
export function parseMeasurement(text){
 const m=/^(\d+(?:\.\d+)?)\s+(\d+)\s*$/.exec(text.trim());
 if(!m)throw Error('invalid GNU time measurement');
 const seconds=Number(m[1]),peakRssKiB=Number(m[2]);
 if(!Number.isFinite(seconds)||!Number.isSafeInteger(peakRssKiB))throw Error('invalid measurement');
 return {seconds,peakRssKiB};
}
export function disjointDirectories(source,out){
 const rel=relative(source,out),back=relative(out,source);
 const outside=x=>x==='..'||x.startsWith('../')||isAbsolute(x);
 if(!outside(rel)||!outside(back))throw Error('output and source directories must be disjoint');
 return true;
}
function run(cmd,args,cwd){return execFileSync(cmd,args,{cwd,env,encoding:'utf8',maxBuffer:1024*1024}).trim();}
function timed(out,label,args){
 console.error('['+label+'] osmium '+args[0]);
 const time=join(out,label+'.time.txt');
 const p=spawnSync('/usr/bin/time',['-f','%e %M','-o',time,'osmium',...args],{cwd:out,env,stdio:'inherit'});
 if(p.error)throw p.error;
 if(p.status!==0)throw Error(label+' failed: '+String(p.status??p.signal));
 return parseMeasurement(readFileSync(time,'utf8'));
}
async function matchingDigest(input,core,out){
 const child=spawn('osmium',['tags-filter','--omit-referenced','--output-format=opl','--no-progress',input,...core],{cwd:out,env,stdio:['ignore','pipe','inherit']});
 const close=once(child,'close');
 const h=createHash('sha256');let lines=0;
 for await(const b of child.stdout){h.update(b);for(const x of b)if(x===10)lines++;}
 const [code,signal]=await close;
 if(code!==0)throw Error('matching object stream failed: '+String(code??signal));
 return {sha256:h.digest('hex'),objects:lines};
}
function refs(out,label,input,relations){
 const args=['check-refs','--no-progress',...(relations?['--check-relations']:[]),input];
 const p=spawnSync('osmium',args,{cwd:out,env,encoding:'utf8',maxBuffer:1024*1024});
 const log=(p.stdout??'')+(p.stderr??'');
 writeFileSync(join(out,label+'.refs.txt'),log,{flag:'wx'});
 if(p.error)throw p.error;
 if(p.status!==0&&p.status!==1)throw Error(label+' check-refs failed: '+String(p.status??p.signal));
 // Exit 1 also covers processing errors. Never assert missing references
 // based solely on that exit status. Preserve the diagnostic text.
 return {exitCode:p.status,status:p.status===0?'satisfied':'not-confirmed',diagnostic:log.replaceAll(input,label+'.osm.pbf').replaceAll(out,'[output]').trim()};
}
async function inspect(out,label,input,core){
 console.error('['+label+'] count, reference checks and tagged-object comparison');
 const info=JSON.parse(run('osmium',['fileinfo','--extended','--json','--no-progress',input],out));
 const counts=Object.fromEntries(['nodes','ways','relations'].map(k=>[k,info.data?.count?.[k]]));
 if(Object.values(counts).some(n=>!Number.isSafeInteger(n)||n<0))throw Error('missing object counts');
 return {file:label+'.osm.pbf',...(await fileHashes(input)),counts,
  refs:{ways:refs(out,label+'-ways',input,false),relations:refs(out,label+'-relations',input,true)},
  matching:await matchingDigest(input,core,out)};
}
async function verifySource(dir,repo){
 const regular=name=>{
  const p=join(dir,name);
  if(realpathSync(p)!==p||!statSync(p).isFile())throw Error('expected regular input file: '+name);
  return p;
 };
 const m=JSON.parse(readFileSync(regular('manifest.json'),'utf8'));
 validateSourceManifest(m);
 const sourceName=new URL(m.sourceUrl).pathname.split('/').at(-1);
 if(m.sourceFile!==sourceName)throw Error('source filename mismatch');
 const source=regular(sourceName),checksum=regular(sourceName+'.md5'),boundary=regular('boundary.geojson');
 const actual=await fileHashes(source);
 if(actual.bytes!==m.bytes||actual.sha256!==m.sha256||actual.providerMd5!==m.providerMd5||
    providerChecksum(readFileSync(checksum,'utf8'),sourceName)!==m.providerMd5||
    digest(readFileSync(boundary))!==m.boundarySha256)throw Error('fixed source mismatch');
 const stationBytes=readFileSync(join(repo,'data/keihan-3way/stations.json'));
 const expected=JSON.stringify(candidateBoundary(JSON.parse(stationBytes)),null,2)+'\n';
 if(digest(stationBytes)!==m.stationSha256||readFileSync(boundary,'utf8')!==expected||
    m.boundaryStatus!=='provisional-extraction-only')throw Error('station or provisional boundary mismatch');
 return {m,source,boundary};
}
async function main(){
 const [sourceArg,outArg,...extra]=process.argv.slice(2);
 if(!sourceArg||!outArg||extra.length||!isAbsolute(sourceArg))throw Error('usage: node compare-local.mjs ABSOLUTE_SOURCE_DIR NEW_ABSOLUTE_OUTPUT_DIR');
 const repo=realpathSync(fileURLToPath(new URL('../../',import.meta.url)));
 if(run('git',['status','--porcelain'],repo))throw Error('clean committed checkout required');
 const head=run('git',['rev-parse','HEAD'],repo);
 const sourceDir=realpathSync(sourceArg),out=outsideCheckoutOutput(repo,outArg);
 disjointDirectories(repo,sourceDir);disjointDirectories(sourceDir,out);
 if(existsSync(out))throw Error('output already exists; choose a new directory');
 if(!existsSync('/usr/bin/time'))throw Error('GNU time is required');
 const free=statfsSync(dirname(out));if(free.bavail*free.bsize<4*1024**3)throw Error('less than 4 GiB free; increase free space before experiment');
 const startedAt=utc();
 console.error('[verify] fixed source and provisional boundary');
 const {m,source,boundary}=await verifySource(sourceDir,repo);
 if(typeof m.head!=='string'||!/^[a-f0-9]{40}$/.test(m.head))throw Error('invalid acquisition head');
 run('git',['merge-base','--is-ancestor',m.head,head],repo);
 const osmiumVersion=run('osmium',['--version'],repo).split('\n')[0];
 const regional=join(out,'regional.osm.pbf'),broad=join(out,'all-multipolygon.osm.pbf'),narrow=join(out,'tag-only.osm.pbf');
 const commands=comparisonCommands(m,{source,boundary,regional,broad,narrow});
 mkdirSync(out,{mode:0o700});
 const measurement={extract:timed(out,'extract',commands.extract),broad:timed(out,'broad',commands.broad),narrow:timed(out,'narrow',commands.narrow)};
 const results={regional:await inspect(out,'regional',regional,commands.core),
  broad:await inspect(out,'all-multipolygon',broad,commands.core),narrow:await inspect(out,'tag-only',narrow,commands.core)};
 const same=(a,b)=>a.sha256===b.sha256&&a.objects===b.objects;
 const matchingPreserved={broad:same(results.regional.matching,results.broad.matching),narrow:same(results.regional.matching,results.narrow.matching)};
 const after=await verifySource(sourceDir,repo);
 if(JSON.stringify(after.m)!==JSON.stringify(m))throw Error('source manifest changed during comparison');
 const report={schema:'phase5-geodata-extraction-v1',head,acquisitionHead:m.head,sourceSha256:m.sha256,boundarySha256:m.boundarySha256,
  stationSha256:m.stationSha256,osmiumVersion,startedAt,finishedAt:utc(),boundaryStatus:m.boundaryStatus,backupStatus:m.backupStatus,
  filters:{core:commands.core,broadExtra:'r/type=multipolygon'},measurement,results,matchingPreserved,
  status:'diagnostics-only',limitations:['single sequential measurement; cache/order effects possible','matched object stream equality within regional extract only','reference checks are not geometry/access/route validation','no field permission or game rule adoption']};
 writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(report,null,2));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
