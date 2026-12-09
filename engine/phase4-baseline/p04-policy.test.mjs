import assert from 'node:assert/strict';
import {chooseP04} from './p04-policy.mjs';
import {runInning} from './vertical-slice.mjs';
import {createP02} from './p02-policy.mjs';
const table={horizon:12,stations:['a','b','c','d'],trips:[],walks:[],buffers:{initial:0,walk:0,samePlatform:0,differentPlatform:0}};
const fallback=createP02(table,{west:['a','b'],east:['c','d']});
const input={teamId:'A',at:0,role:'runner',ownPosition:{mode:'station',stationId:'a',readyAt:0},publishedLocations:[],
  actionHints:[{actionId:'west',kind:'route-query',destination:'b'},{actionId:'east',kind:'route-query',destination:'c'}]};
const estimates=[{actionId:'west',stationId:'b',readyAt:2},{actionId:'east',stationId:'c',readyAt:1}];
const args={input,estimates,rng:42,objective:{kind:'fixed-west-visit',sampleAt:2,verified:true},fallback};
assert.equal(chooseP04(args).actionId,'west');
assert.deepEqual(chooseP04(args),chooseP04({...args,input:{...input,secret:'c'},estimates:estimates.toReversed()}));
assert.deepEqual(chooseP04({...args,objective:null}),fallback.choose(input,estimates,42));
assert.throws(()=>chooseP04({...args,input:{...input,role:'hunter'}}));
assert.throws(()=>chooseP04({...args,objective:{...args.objective,hidden:'d'}}));
const seeds=Array.from({length:32},(_,i)=>Math.imul(i,0x9e3779b9)>>>0);
let achieved=0;
for(const teamCount of [2,3]){
 for(const seed of seeds){
  const opt={seed,teamCount,runner:'A',inning:'i1',encounter:'denied',visitMission:true,policyByRole:{runner:'P04',hunter:'P02'}};
  const x=runInning(opt);
  assert.deepEqual(x,runInning(opt));
  assert.equal(x.kind,'normal');
  achieved+=x.generatedMissionRows.length;
  const hidden=runInning({...opt,hunterStart:'c'});
  assert.deepEqual(x.decisionTrace.filter(d=>d.team==='A'),hidden.decisionTrace.filter(d=>d.team==='A'));
  const unverified=runInning({...opt,visitVerified:false});
  assert.equal(unverified.generatedMissionRows.length,0);
  assert.deepEqual(x.decisionTrace.filter(d=>d.team==='A'),unverified.decisionTrace.filter(d=>d.team==='A'));
 }
}
assert.ok(achieved>0);
console.log('P04 main objective checks passed; achieved fixtures: '+achieved);
