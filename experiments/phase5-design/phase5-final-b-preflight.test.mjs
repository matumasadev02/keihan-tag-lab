import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {lockedPlan,fixtureRecord,saveFixture,collectFixtures,analyzeFixtures} from './phase5-final-b-preflight.mjs';
import {runGroup} from './phase5-b-pilot.mjs';
const p=lockedPlan();
const hash=b=>createHash('sha256').update(b).digest('hex');
test('locked plan counts and allocation balance; actual pilot rejects reserved group',()=>{
 assert.equal(p.expectedGroups,1024);
 assert.equal(p.expectedMatches,4096);
 assert.equal(p.expectedInnings,10240);
 assert.equal(p.protocolHash,'1e0b4c530b17d6e77221e22dbdf10af193273c07836b9c926f3b06e49dc53e76');
 assert.equal(new Set(p.groups.map(g=>g.id)).size,1024);
 for(const profile of ['reference','later','frequent','original'])for(const teamCount of [2,3]){
   const counts=Object.entries(p.counts).filter(([k])=>k.startsWith(profile+'/'+teamCount+'/')).map(([,v])=>v);
   assert.equal(counts.length,teamCount===2?6:9);
   assert.equal(counts.reduce((a,b)=>a+b,0),128);
   assert.ok(Math.max(...counts)-Math.min(...counts)<=1);
 }
 assert.throws(()=>runGroup(p.groups[0]),/final locked/);
});
test('full-size synthetic collection has 128 complete blocks and no actual authorization',()=>{
 const records=p.groups.map(fixtureRecord);
 const manifest=Object.fromEntries(records.map(r=>{
   const b=Buffer.from(JSON.stringify(r)+'\n');return [r.group.id,{sha256:hash(b),bytes:b.length}];
 }));
 const report={schema:p.schema,synthetic:true,authorization:false,finalLocked:true,protocolHash:p.protocolHash,
   expectedGroups:1024,expectedMatches:4096,missing:[],records,manifest};
 const a=analyzeFixtures(report);
 assert.equal(a.complete,true);assert.equal(a.completeSeedBlocks,128);
 assert.equal(a.authorization,false);assert.equal(a.finalLocked,true);assert.equal(a.synthetic,true);
 const expected=[1,1,-1/30,4/3];
 for(const [k,m] of a.syntheticMetrics.entries()){
   assert.ok(Math.abs(m.mean-expected[k])<1e-10);
   assert.ok(m.ci9875.every(x=>Math.abs(x-expected[k])<1e-10));
 }
 const first=records[0].group.id;
 const incomplete={...report,records:records.slice(1),missing:[first],manifest:{...manifest}};
 delete incomplete.manifest[first];
 const b=analyzeFixtures(incomplete);
 assert.equal(b.complete,false);assert.equal(b.completeSeedBlocks,127);assert.equal(b.syntheticMetrics,null);
 assert.throws(()=>analyzeFixtures({...report,synthetic:false}),/schema/);
 assert.throws(()=>analyzeFixtures({...report,manifest:{...manifest,[first]:{sha256:'bad',bytes:0}}}),/manifest/);
});
test('fixture storage resumes and rejects corruption, stale locks and nonfixture directories',()=>{
 const root=mkdtempSync(join(tmpdir(),'phase5-final-preflight-'));
 try{
   const out=join(root,'fixture'),id=p.groups[0].id;
   const a=saveFixture(out,id),b=saveFixture(out,id);
   assert.deepEqual(a,b);
   const c=collectFixtures(out);assert.equal(c.records.length,1);assert.equal(c.missing.length,1023);
   assert.equal(analyzeFixtures(c).syntheticMetrics,null);
   const file=join(out,'SYNTHETIC-'+id+'.json'),original=readFileSync(file);
   writeFileSync(file,'{}');assert.throws(()=>saveFixture(out,id),/record mismatch/);
   writeFileSync(file,original);mkdirSync(file+'.lock');
   assert.throws(()=>collectFixtures(out),/unfinished/);
   const other=join(root,'other');mkdirSync(other);writeFileSync(join(other,'actual.json'),'{}');
   assert.throws(()=>saveFixture(other,id),/nonfixture/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
