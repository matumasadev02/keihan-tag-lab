import assert from 'node:assert/strict';
import {policyInput} from '../../../engine/phase4-baseline/contract.mjs';
import {p01} from '../../../engine/phase4-baseline/vertical-slice.mjs';
import {createP02} from '../../../engine/phase4-baseline/p02-policy.mjs';
import {createP03} from '../../../engine/phase4-baseline/p03-policy.mjs';
import {chooseP04} from '../../../engine/phase4-baseline/p04-policy.mjs';
const stop=(stationId,arrival,departure,canBoard,canAlight)=>({stationId,arrival,departure,canBoard,canAlight,platformId:'p'});
const table={horizon:20,stations:['a','b','c','d'],trips:[
 {tripId:'t',serviceId:'s',stops:[stop('a',3,3,true,false),stop('b',5,5,false,true)]},
 {tripId:'u',serviceId:'s',stops:[stop('b',7,7,true,false),stop('c',9,9,false,true)]}],
 walks:[{linkId:'ad',fromStationId:'a',toStationId:'d',duration:2}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}};
const regions={west:['a','b'],east:['c','d']};
const p02=createP02(table,regions),p03=createP03(table,regions);
const hints=[{actionId:'wait',kind:'wait',destination:null},{actionId:'walk-d',kind:'route-query',destination:'d'}];
const estimates=[{actionId:'wait',stationId:'a',readyAt:3},{actionId:'walk-d',stationId:'d',readyAt:4}];
const input={teamId:'A',at:2,role:'runner',ownPosition:{mode:'station',stationId:'a',readyAt:2},publishedLocations:[],actionHints:hints};
const hunter={...input,role:'hunter',teamId:'B'};
const projected=(raw,reverse=false)=>policyInput({...raw,actionHints:reverse?[...hints].reverse():hints});
const draw=rng=>(Math.imul(1664525,rng)+1013904223)>>>0;
const variants=[
 {name:'P01',raw:input,choose:(v,e,r)=>p01(v,r)},
 {name:'P02 runner',raw:input,choose:(v,e,r)=>p02.choose(v,e,r)},
 {name:'P02 hunter',raw:hunter,choose:(v,e,r)=>p02.choose(v,e,r)},
 {name:'P03 hunter',raw:{...hunter,regionNotices:[{slot:2,teamId:'A',region:'west',observedAt:0}]},choose:(v,e,r)=>p03.choose(v,e,r)},
 {name:'P04 runner',raw:input,choose:(v,e,r)=>chooseP04({input:v,estimates:e,rng:r,objective:{kind:'fixed-station-visit',sampleAt:4,stationId:'d'},fallback:p02})}
];
for(const {name,raw,choose} of variants)for(const seed of [0,1,42,0xffffffff]){
 const v=projected(raw),other=projected({...raw,privateOpponent:{station:'c'},privateSub:{held:true}},true);
 assert.deepEqual(v,other,name+' projection');
 const result=choose(v,estimates,seed);
 assert.ok(hints.some(h=>h.actionId===result.actionId),name+' legal');
 assert.equal(result.rng,draw(seed),name+' draw');
 assert.deepEqual(result,choose(other,[...estimates].reverse(),seed),name+' input order and hidden fields');
 assert.deepEqual(result,choose(v,estimates,seed),name+' replay');
}
for(const seed of [0,42,0xffffffff]){
 const unknown=projected({...hunter,regionNotices:[{slot:2,teamId:'A',region:null,observedAt:null}]});
 assert.deepEqual(p03.choose(unknown,estimates,seed),p02.choose(unknown,estimates,seed));
 assert.deepEqual(p03.choose(projected(hunter),estimates,seed),p02.choose(projected(hunter),estimates,seed));
}
assert.throws(()=>p01({...projected(input),actionHints:[]},0),TypeError);
assert.throws(()=>p02.choose(projected(input),[{...estimates[0],stationId:'c'},estimates[1]],0),TypeError);
assert.throws(()=>p03.choose(projected(input),estimates,0),TypeError);
assert.throws(()=>chooseP04({input:projected(hunter),estimates,rng:0,objective:null,fallback:p02}),TypeError);
assert.throws(()=>policyInput({...hunter,regionNotices:[{slot:3,teamId:'A',region:'west',observedAt:3}]}),TypeError);
console.log('4-station baseline policy projection, legal hints, one draw, replay, missing observation and role checks passed');
