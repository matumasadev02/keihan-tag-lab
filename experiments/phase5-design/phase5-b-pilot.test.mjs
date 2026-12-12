import assert from 'node:assert/strict';
import {planGroups,runGroup,settingsForCondition,protocolHash,protocol} from './phase5-b-pilot.mjs';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
const dev=planGroups(),reserved=planGroups('reserved');
assert.equal(dev.length,64);assert.equal(reserved.length,1024);
assert.equal(reserved.reduce((n,g)=>n+g.conditions.length,0),4096);
assert.equal(new Set(reserved.map(g=>g.id)).size,1024);
assert.equal(protocol.finalLocked,true);assert.match(protocolHash,/^[0-9a-f]{64}$/);
for(const p of protocol.profiles)for(const teamCount of [2,3]){
 const gs=reserved.filter(g=>g.profile===p.id&&g.teamCount===teamCount),counts=new Map();
 for(const g of gs){const k=JSON.stringify(g.controls);counts.set(k,(counts.get(k)??0)+1);}
 assert.equal(counts.size,teamCount===2?6:9);
 assert.ok(Math.max(...counts.values())-Math.min(...counts.values())<=1);
}
assert.throws(()=>runGroup(reserved[0]),/final locked/);
assert.throws(()=>runGroup({...dev[0],seed:200000}),/final locked/);
const g=dev.find(g=>g.profile==='reference'&&g.teamCount===2&&g.controls.phaseOffset===120&&g.controls.rngOrder==='BA');
assert.ok(g);
const rows=runGroup(g);
assert.equal(rows.length,4);assert.ok(rows.every(r=>r.normal));
for(const row of rows){
 assert.deepEqual(row.innings.map(i=>i.runner),['A','B']);
 assert.equal(row.innings[0].start,settingsForCondition(g,row.condition).clock.h0+120);
 assert.ok(Number.isFinite(row.metrics.hunterPoints));
}
const settings=settingsForCondition(g,g.conditions[0]),run=createBoardMatch(settings);
assert.throws(()=>run({teamCount:2,seed:g.seed,encounter:'verified',researchControls:{...g.controls,rngOrder:'ABC'}}),/research controls/);
assert.throws(()=>run({teamCount:2,seed:g.seed,encounter:'verified',researchControls:{...g.controls,allocation:'cycle-forward'}}),/research controls/);
console.log('PHASE5_B_PILOT pair control, plan balance and reserved execution gate passed');
