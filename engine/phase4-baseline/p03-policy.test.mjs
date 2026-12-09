import assert from 'node:assert/strict';
import {createP03} from './p03-policy.mjs';
import {createP02} from './p02-policy.mjs';
import {runInning} from './vertical-slice.mjs';
import {runClockedPair} from './clocked-pair.mjs';
import {runThreeCycle} from './three-cycle.mjs';
const table={horizon:12,stations:['a','b','c','d'],trips:[],
  walks:[{linkId:'bc',fromStationId:'b',toStationId:'c',duration:2},{linkId:'cd',fromStationId:'c',toStationId:'d',duration:3}],
  buffers:{initial:0,walk:0,samePlatform:0,differentPlatform:0}};
const regions={west:['a','b'],east:['c','d']},p=createP03(table,regions),base=createP02(table,regions);
const view={teamId:'B',role:'hunter',at:4,ownPosition:{mode:'station',stationId:'b',readyAt:0},publishedLocations:[],
  actionHints:[{actionId:'wait',kind:'wait',destination:null},{actionId:'c',kind:'route-query',destination:'c'}],
  regionNotices:[{slot:4,teamId:'A',region:'west',observedAt:2}]};
const estimates=[{actionId:'wait',stationId:'b',readyAt:6},{actionId:'c',stationId:'c',readyAt:6}];
assert.deepEqual(p.possible(view).stations,['a','b','c']);
assert.deepEqual(p.possible({...view,at:7}).stations,['a','b','c','d']);
assert.deepEqual(p.possible({...view,regionNotices:[{...view.regionNotices[0],observedAt:4}]}).stations,['a','b']);
assert.deepEqual(p.choose(view,estimates,42),p.choose({...view,hidden:'d'},estimates.toReversed(),42));
const unknown={...view,regionNotices:[{slot:4,teamId:'A',region:null,observedAt:null}]};
assert.deepEqual(p.choose(unknown,estimates,42),base.choose(unknown,estimates,42));
assert.throws(()=>p.possible({...view,role:'runner',regionNotices:[]}));
const seeds=Array.from({length:32},(_,i)=>Math.imul(i,0x9e3779b9)>>>0);
let differences=0;
for(const teamCount of [2,3]){
 for(const seed of seeds){
  const opts={seed,teamCount,runner:'A',inning:'i1',encounter:'denied',extendedRailFixture:true,
    policyByRole:{runner:'P04',hunter:'P03'},visitMission:true,autoSub:true,regionOptions:{delay:1,maxAge:2,verified:true}};
  const x=runInning(opts);
  assert.equal(x.kind,'normal');assert.deepEqual(x,runInning(opts));
  const y=runInning({...opts,autoSub:false});
  assert.deepEqual(x.decisionTrace.filter(d=>d.team!=='A'),y.decisionTrace.filter(d=>d.team!=='A'));
  const z=runInning({...opts,policyByRole:{runner:'P04',hunter:'P02'}});
  if(JSON.stringify(x.events)!==JSON.stringify(z.events))differences++;
 }
 const run=teamCount===2?runClockedPair:runThreeCycle;
 const full=run({seed:42,K:8,Q:8,encounter:'denied',policyByRole:{runner:'P04',hunter:'P03'},
   missionByRunner:{A:{visitMission:true,autoSub:true,regionOptions:{delay:1,maxAge:2,verified:true}}},subPoint:1});
 assert.equal(full.kind,'normal');assert.ok(full.missionRanking.groups);
}
assert.ok(differences>0);
console.log('P03 reachable station checks passed; trajectory differences: '+differences);
