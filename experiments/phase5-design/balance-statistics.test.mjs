import assert from 'node:assert/strict';
import {analyzeDevelopment} from './balance-statistics.mjs';
import {buildGroups,protocolHash} from './balance-batch.mjs';
const groups=buildGroups();
const make=(g,mode)=>{
 const extra=mode==='avoidance'?180:0;
 const values={survival:g.teamCount*(900+extra),issued:g.teamCount,achieved:g.teamCount,captures:1};
 return {profile:g.profile.id,teamCount:g.teamCount,seed:g.seed,encounter:g.encounter,mode,
 metrics:Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{key:JSON.stringify([g.profile.id,g.teamCount,g.seed,g.encounter]),state:'normal',value}]))};
};
const full={schema:'phase5-balance-collection-v1',origin:{protocolHash},expected:64,complete:64,missing:[],rows:groups.flatMap(g=>g.modes.map(m=>make(g,m)))};
const result=analyzeDevelopment(full,{draws:1000}),primary=result.pooled.find(p=>p.control==='public-greedy'&&p.treatment==='avoidance');
assert.equal(primary.completeSeedBlocks,8);assert.equal(primary.eligible,true);
assert.ok(Math.abs(primary.metrics.survival.mean-.1)<1e-12);
assert.ok(primary.metrics.survival.ci95.every(x=>Math.abs(x-.1)<1e-12));
assert.deepEqual(primary.metrics.achieved.ci95,[0,0]);assert.equal(result.provisionalStatisticalGate,'statistical-threshold-met');
assert.equal(result.adoption,'not-authorized-development-only');
assert.deepEqual(result,analyzeDevelopment(full,{draws:1000}));
const partial={...full,complete:63,missing:[groups[0].key],rows:full.rows.slice(4)};
const pr=analyzeDevelopment(partial,{draws:1000});
assert.equal(pr.provisionalStatisticalGate,'insufficient-data');assert.equal(pr.pooled[2].metrics.survival.ci95,null);
const bad=structuredClone(full);for(const m of Object.values(bad.rows[3].metrics)){m.state='pending';m.value=null;}
const pending=analyzeDevelopment(bad,{draws:1000});assert.equal(pending.pooled[2].completeSeedBlocks,7);assert.equal(pending.pooled[2].metrics.survival.ci95,null);
const duplicate={...full,rows:[...full.rows,full.rows[0]]};assert.throws(()=>analyzeDevelopment(duplicate),TypeError);
const wrong=structuredClone(full);wrong.rows[0].metrics.survival.value=999999;assert.throws(()=>analyzeDevelopment(wrong),TypeError);
const final=structuredClone(full);final.rows[0].seed=200000;assert.throws(()=>analyzeDevelopment(final),TypeError);
console.log('BALANCE_STATISTICS normalized metrics, seeded cluster resampling, missingness and development-only gate passed');

const audited=structuredClone(full);
const sample=audited.rows.find(r=>r.teamCount===3);
sample.roleAudit=[{inning:'i1',runner:'A',hunters:['B','C'],L:900,T:1800,achieved:1,score:{runner:'1/2',hunter:'1/2'},allocation:{A:'0',B:'14400',C:'14400'}}];
sample.teamTotals={denominator:3600,runner:{A:'14400',B:'0',C:'0'},hunter:{A:'0',B:'14400',C:'14400'}};
const scores=analyzeDevelopment(audited,{draws:1000}).summaries.find(s=>s.profile===sample.profile&&s.teamCount===3&&s.mode===sample.mode).roleScoreDistributions;
assert.equal(scores.auditMatches,1);assert.equal(scores.teams[0].runnerBaseRatio.mean,.5);
assert.equal(scores.teams[1].threeTeamHunterAllocatedPoints.mean,4);
