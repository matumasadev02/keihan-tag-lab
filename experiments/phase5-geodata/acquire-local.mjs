// Explicit local acquisition, never called by CI. Raw files stay outside git.
import {createHash} from 'node:crypto';
import {createReadStream,readFileSync,writeFileSync,mkdirSync,realpathSync,statSync,statfsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve,join,relative,isAbsolute,dirname,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateSourceManifest} from './source-manifest.mjs';

const digest=(algo,bytes)=>createHash(algo).update(bytes).digest('hex');
const utc=()=>new Date().toISOString().replace(/\.\d{3}Z$/,'Z');
export function candidateBoundary(stations,padding=0.04){
 if(!Array.isArray(stations)||stations.length!==59||new Set(stations.map(s=>s.id)).size!==59||
    !Number.isFinite(padding)||padding<=0||padding>0.2||
    stations.some(s=>typeof s.id!=='string'||!Number.isFinite(s.lat)||!Number.isFinite(s.lng)||s.lat<34||s.lat>36||s.lng<134||s.lng>137))
   throw TypeError('expected 59 unique Kansai station coordinates');
 const min=(k)=>Math.min(...stations.map(s=>s[k]))-padding;
 const max=(k)=>Math.max(...stations.map(s=>s[k]))+padding;
 const w=min('lng'),e=max('lng'),s=min('lat'),n=max('lat');
 return {type:'Feature',properties:{purpose:'provisional-extraction-only',paddingDegrees:padding,stationCount:59},
  geometry:{type:'Polygon',coordinates:[[[w,s],[e,s],[e,n],[w,n],[w,s]]]}};
}
export function providerChecksum(raw,name){
 const m=/^([a-fA-F0-9]{32})[ \t]+\*?([^\s]+)\s*$/.exec(raw);
 if(!m||m[2]!==name)throw Error('provider checksum filename or format mismatch');
 return m[1].toLowerCase();
}
export async function fileHashes(path){
 const h=createHash('sha256'),m=createHash('md5');let bytes=0;
 for await(const b of createReadStream(path)){h.update(b);m.update(b);bytes+=b.length;}
 return {bytes,sha256:h.digest('hex'),providerMd5:m.digest('hex')};
}
export function validateSourceUrl(url){
 if(typeof url!=='string'||!/^https:\/\/download\.geofabrik\.de\/asia\/japan\/(?:kansai\/)?kansai-(?:latest|\d{6})\.osm\.pbf$/.test(url))throw TypeError('explicit public Geofabrik Kansai PBF URL required');
 return url;
}
export function outsideCheckoutOutput(repo,outArg){
 if(typeof outArg!=='string'||!isAbsolute(outArg))throw Error('absolute output path required');
 const parent=realpathSync(dirname(resolve(outArg))),out=join(parent,basename(resolve(outArg)));
 const rel=relative(realpathSync(repo),out);
 if(rel===''||(!rel.startsWith('../')&&rel!=='..'))throw Error('output must be outside checkout');
 return out;
}
function run(cmd,args,cwd){return execFileSync(cmd,args,{cwd,encoding:'utf8',maxBuffer:1024*1024}).trim();}
function fetch(url,path,cwd){
 execFileSync('curl',['--fail','--progress-bar','--show-error','--proto','=https','--location','--proto-redir','=https','--retry','2','--connect-timeout','20','--max-time','1800','--output',path,url],{cwd,stdio:'inherit'});
}
async function main(){
 const [sourceUrl,outArg,...extra]=process.argv.slice(2);
 validateSourceUrl(sourceUrl);
 if(!outArg||extra.length)throw Error('usage: node acquire-local.mjs SOURCE_URL NEW_ABSOLUTE_OUTPUT_DIR');
 const repo=realpathSync(fileURLToPath(new URL('../../',import.meta.url)));
 if(run('git',['status','--porcelain'],repo))throw Error('clean committed checkout required');
 const head=run('git',['rev-parse','HEAD'],repo);
 const out=outsideCheckoutOutput(repo,outArg),parent=dirname(out);
 const free=statfsSync(parent);if(free.bavail*free.bsize<2*1024**3)throw Error('less than 2 GiB free; acquisition only');
 const osmiumVersion=run('osmium',['--version'],repo).split('\n')[0];
 const stationBytes=readFileSync(join(repo,'data/keihan-3way/stations.json'));
 const boundary=Buffer.from(JSON.stringify(candidateBoundary(JSON.parse(stationBytes)),null,2)+'\n');
 // mkdir is exclusive; failures preserve partial data but never publish manifest.
 mkdirSync(out,{mode:0o700});
 const name=new URL(sourceUrl).pathname.split('/').at(-1),pbf=join(out,name),check=join(out,name+'.md5');
 writeFileSync(join(out,'boundary.geojson'),boundary,{flag:'wx'});
 const started=utc();
 console.error('[1/4] Download provider checksum');
 fetch(sourceUrl+'.md5',check,out);
 const expected=providerChecksum(readFileSync(check,'utf8'),name);
 console.error('[2/4] Download PBF');
 fetch(sourceUrl,pbf,out);
 console.error('[3/4] Verify MD5 and SHA-256');
 const actual=await fileHashes(pbf);
 if(actual.providerMd5!==expected||actual.bytes!==statSync(pbf).size)throw Error('PBF checksum mismatch; do not reuse this directory');
 console.error('[4/4] Read PBF timestamp and write manifest');
 const info=run('osmium',['fileinfo','-g','header.option.osmosis_replication_timestamp',pbf],out);
 if(!info)throw Error('missing source timestamp; no manifest emitted');
 const dataAt=new Date(info).toISOString().replace(/\.\d{3}Z$/,'Z');
 const m={schema:'phase5-geodata-source-v1',region:'kansai',license:'ODbL-1.0',sourceUrl,checksumUrl:sourceUrl+'.md5',
  ...actual,retrievedAt:utc(),dataAt,boundarySha256:digest('sha256',boundary),osmiumVersion,
  stationSha256:digest('sha256',stationBytes),sourceFile:name,startedAt:started,head,
  boundaryStatus:'provisional-extraction-only',backupStatus:'not-verified'};
 validateSourceManifest(m);
 writeFileSync(join(out,'manifest.json'),JSON.stringify(m,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(m,null,2));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
