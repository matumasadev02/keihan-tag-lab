import assert from 'node:assert/strict';
import {planGroups,orders,runGroup,summarize} from './balanced-development.mjs';
import {check,protocolHash} from './balanced-development-batch.mjs';
import {profiles,settingsFor} from './long-balance.mjs';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
const groups=planGroups(),natural=groups.filter(g=>g.kind==='natural'),balanced=groups.filter(g=>g.kind==='order');
assert.equal(natural.length,32);assert.equal(balanced.length,96);assert.equal(groups.reduce((n,g)=>n+g.conditions.length,0),320);
assert.equal(new Set(groups.map(g=>g.id)).size,128);
assert.ok(groups.every(g=>g.seed>=100054&&g.seed<=100061));
for(const profile of ['reference','original'])for(let seed=100054;seed<=100061;seed++){
 const gs=balanced.filter(g=>g.profile===profile&&g.seed===seed);
 assert.deepEqual(gs.map(g=>g.order),orders);
 for(const t of 'ABC')for(const position of [0,1,2])assert.equal(gs.filter(g=>g.order[position]===t).length,2);
}
assert.equal(protocolHash.length,64);
assert.throws(()=>runGroup({...groups[0],seed:200000}),/unplanned/);
const s=settingsFor(profiles[0],'public-greedy',3),run=createBoardMatch(s);
assert.throws(()=>run({teamCount:3,seed:100054,encounter:'verified',researchRunnerOrder:['A','A','B']}),/research runner order/);
assert.throws(()=>run({teamCount:2,seed:100054,encounter:'verified',researchRunnerOrder:['A','B','C']}),/research runner order/);
// A full crossed-order pair (two actual matches), rather than all 320 in CI.
const g=balanced.find(g=>g.profile==='reference'&&g.seed===100054&&g.order==='CBA'),rows=runGroup(g);
assert.ok(rows.every(r=>r.normal));assert.ok(rows.every(r=>r.innings.map(i=>i.runner).join('')==='CBA'));
for(let j=0;j<3;j++)for(const h of rows[0].innings[j].hunters){
 assert.notEqual(rows[0].innings[j].hunterStations[h],rows[1].innings[j].hunterStations[h]);
 assert.equal(rows[0].innings[j].start,rows[1].innings[j].start);
}
const o={protocolHash},record={schema:'phase5-balanced-group-v1',origin:o,group:g,rows};
assert.equal(check(record,g,o),record);assert.throws(()=>check({...record,rows:rows.slice(1)},g,o));
const summary=summarize([record]);assert.equal(summary.receivedMatches,2);assert.equal(summary.expectedMatches,320);
assert.ok(summary.balanced.every(x=>!x.complete));assert.ok(summary.paired.every(x=>x.complete===0&&x.mean===null));
console.log('BALANCED_DEVELOPMENT_SMOKE '+JSON.stringify({group:g,rows:rows.map(r=>({condition:r.condition,normal:r.normal,innings:r.innings,hunterTotals:r.hunterTotals,elapsedMs:r.elapsedMs}))}));

const n=natural.find(g=>g.profile==='reference'&&g.seed===100054),nr=runGroup(n);
assert.equal(nr.length,4);assert.ok(nr.every(r=>r.normal));
assert.ok(nr.every(r=>r.innings.map(i=>i.runner).join('')===nr[0].innings.map(i=>i.runner).join('')));
const mission=nr.find(r=>r.condition.hunterMode==='belief'&&!r.condition.swap).mission;
assert.equal(mission.length,48);
assert.ok(mission.some(m=>m.status==='proposed'));
assert.ok(mission.every(m=>m.status!=='proposed'||m.verifiedCount>0&&m.selected));
const ns=summarize([{group:n,rows:nr}]);
assert.equal(ns.receivedMatches,4);
assert.equal(ns.paired.filter(x=>x.profile==='reference').length,3);
assert.ok(ns.paired.filter(x=>x.profile==='reference').every(x=>x.complete===1));
console.log('BALANCED_NATURAL_SMOKE '+JSON.stringify({group:n,rows:nr.map(r=>({condition:r.condition,normal:r.normal,innings:r.innings,hunterTotals:r.hunterTotals,elapsedMs:r.elapsedMs,mission:r.mission})),summary:ns.paired.filter(x=>x.profile==='reference')}));
