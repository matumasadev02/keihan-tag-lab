import assert from 'node:assert/strict';
import {runRailWeightSensitivity} from './rail-weight-sensitivity.mjs';
const r=runRailWeightSensitivity();
assert.deepEqual(runRailWeightSensitivity(),r);
assert.equal(r.rows.length,60);
for(const c of r.catalogues){
 assert.equal(c.cats.length,8);
 assert.deepEqual(c.cats.map(x=>x.candidates.map(y=>y.id)),r.catalogues[0].cats.map(x=>x.candidates.map(y=>y.id)));
}
for(const row of r.rows){
 assert.equal(row.draws.length,64);
 assert.equal(row.selected,64);
 for(const d of row.draws){
   assert.equal(d.nextSeed,(Math.imul(d.seed,1664525)+1013904223)>>>0);
   assert.ok(d.eligibleIds.includes(d.selectedId));
 }
}
for(const target of [250,500,750]){
 const rows=r.rows.filter(x=>x.targetDifficulty===target&&x.method==='M1');
 assert.ok(rows.every(x=>JSON.stringify(x.draws)===JSON.stringify(rows[0].draws)));
 const a=r.rows.find(x=>x.targetDifficulty===target&&x.method==='M2a'&&x.weightId==='movement-only');
 const b=r.rows.find(x=>x.targetDifficulty===target&&x.method==='M2a'&&x.weightId==='balanced');
 assert.ok(a.mean[2]>=b.mean[2]);
}
console.log('RAIL_WEIGHT_SUMMARY '+JSON.stringify(r.rows.filter(x=>x.method==='M2a').map(({targetDifficulty,weightId,selected,distinct,mean})=>({targetDifficulty,weightId,selected,distinct,mean}))));
