import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readdirSync,cpSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {executeDevelopment,validateRecord,saveDevelopment,collectDevelopment,schema} from './phase5-b-evidence-dev.mjs';
import {planGroups,protocolHash,runGroup} from './phase5-b-pilot.mjs';
const o={commit:'a'.repeat(40),protocolHash,node:'v22.14.0',platform:'linux',arch:'x64'};
test('reserved IDs cannot enter execution or storage',()=>{
 const id=planGroups('reserved')[0].id;
 const dir=mkdtempSync(join(tmpdir(),'phase5-evidence-lock-'));
 try{
   assert.throws(()=>executeDevelopment(id,o),/final locked/);
   assert.throws(()=>saveDevelopment(dir,id),/final locked/);
   assert.deepEqual(readdirSync(dir),[]);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('actual development group: full evidence, unchanged pilot metrics, tamper rejection',t=>{
 const g=planGroups().find(g=>g.profile==='reference'&&g.teamCount===2&&g.seed===100054);
 const eligible=process.version==='v22.14.0'&&process.platform==='linux'&&process.arch==='x64';
 if(process.env.EXPECTED_SHA)assert.ok(eligible,'CI must exercise the pinned storage runtime');
 let record,actualOrigin=o;
 if(eligible){
   const root=mkdtempSync(join(tmpdir(),'phase5-evidence-probe-'));
   t.after(()=>rmSync(root,{recursive:true,force:true}));
   const out=join(root,'original'),copy=join(root,'copy'),index=join(root,'collection.json');
   const a=saveDevelopment(out,g.id),b=saveDevelopment(out,g.id);
   assert.deepEqual(a,b);
   record=a.record;actualOrigin=record.origin;
   const collected=collectDevelopment(out);
   assert.equal(collected.entries.length,1);assert.equal(collected.missing.length,63);
   cpSync(out,copy,{recursive:true});
   assert.deepEqual(collectDevelopment(copy),collected);
   writeFileSync(index,JSON.stringify(collected));
   const script=fileURLToPath(new URL('./audit_b_development_evidence.py',import.meta.url));
   const report=JSON.parse(execFileSync('python3',[script,copy,index],{encoding:'utf8'}));
   assert.equal(report.receivedGroups,1);assert.equal(report.results[0].cases.length,4);
   const file=join(copy,g.id+'.json'),bytes=readFileSync(file);
   writeFileSync(file,Buffer.concat([bytes,Buffer.from(' ')]));
   assert.throws(()=>execFileSync('python3',[script,copy,index],{stdio:'pipe'}));
   writeFileSync(file,bytes);
   t.diagnostic('actual pinned-runtime save/resume/copy and independent Python audit passed');
 }else{
   t.diagnostic('storage probe skipped: requires Linux x64 Node 22.14.0; exercising in-memory engine only');
   record=executeDevelopment(g.id,o);
 }
 assert.equal(record.schema,schema);
 assert.equal(record.synthetic,false);
 assert.equal(record.finalLocked,true);
 assert.equal(record.authorization,false);
 assert.equal(record.cases.length,4);
 assert.deepEqual(validateRecord(JSON.parse(JSON.stringify(record)),g.id,actualOrigin),JSON.parse(JSON.stringify(record)));
 const control=runGroup(g);
 for(const [j,c] of record.cases.entries()){
   assert.deepEqual(c.summary.metrics,control[j].metrics);
   assert.equal(c.summary.normal,control[j].normal);
   assert.equal(c.match.manifest.stationCount,59);
   if(c.condition.hunterMode==='belief')assert.ok(c.summary.prediction.required>0);
   else assert.equal(c.summary.prediction,null);
 }
 const changed=structuredClone(record);changed.cases[0].summary.matchHash='wrong';
 assert.throws(()=>validateRecord(changed,g.id,actualOrigin),/summary mismatch/);
 const other=structuredClone(record);other.group.seed=200000;
 assert.throws(()=>validateRecord(other,g.id,actualOrigin),/identity/);
});
