import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {executeDevelopment,validateRecord,saveDevelopment,schema} from './phase5-b-evidence-dev.mjs';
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
test('actual development group: full evidence, unchanged pilot metrics, tamper rejection',()=>{
 const g=planGroups().find(g=>g.profile==='reference'&&g.teamCount===2&&g.seed===100054);
 const record=executeDevelopment(g.id,o);
 assert.equal(record.schema,schema);
 assert.equal(record.synthetic,false);
 assert.equal(record.finalLocked,true);
 assert.equal(record.authorization,false);
 assert.equal(record.cases.length,4);
 assert.deepEqual(validateRecord(JSON.parse(JSON.stringify(record)),g.id,o),JSON.parse(JSON.stringify(record)));
 const control=runGroup(g);
 for(const [j,c] of record.cases.entries()){
   assert.deepEqual(c.summary.metrics,control[j].metrics);
   assert.equal(c.summary.normal,control[j].normal);
   assert.equal(c.match.manifest.stationCount,59);
   if(c.condition.hunterMode==='belief')assert.ok(c.summary.prediction.required>0);
   else assert.equal(c.summary.prediction,null);
 }
 const changed=structuredClone(record);changed.cases[0].summary.matchHash='wrong';
 assert.throws(()=>validateRecord(changed,g.id,o),/summary mismatch/);
 const other=structuredClone(record);other.group.seed=200000;
 assert.throws(()=>validateRecord(other,g.id,o),/identity/);
});
