import {createP03Runner} from './runner-policy.mjs';
import {createP02} from '../../../engine/phase4-baseline/p02-policy.mjs';
function selfTest(createP03Runner,createP02){
 const table={horizon:12,stations:["a","b","c","d"],trips:[],walks:[
  {linkId:"ab",fromStationId:"a",toStationId:"b",duration:2},{linkId:"ac",fromStationId:"a",toStationId:"c",duration:2},
  {linkId:"bc",fromStationId:"b",toStationId:"c",duration:3},{linkId:"bd",fromStationId:"b",toStationId:"d",duration:2}],buffers:{initial:0,walk:0,samePlatform:0,differentPlatform:0}};
 const regions={west:["a","b"],east:["c","d"]},p=createP03Runner(table,regions,{maxAgeSeconds:2}),base=createP02(table,regions);
 const view={teamId:"A",role:"runner",at:4,ownPosition:{mode:"station",stationId:"a",readyAt:4},publishedLocations:[],actionHints:[{actionId:"wait",kind:"wait",destination:null},{actionId:"b",kind:"route-query",destination:"b"},{actionId:"c",kind:"route-query",destination:"c"}]};
 const es=[{actionId:"wait",stationId:"a",readyAt:6},{actionId:"b",stationId:"b",readyAt:6},{actionId:"c",stationId:"c",readyAt:6}];
 const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("mismatch "+JSON.stringify([a,b]));};
 const one={teamId:"B",stationId:"a",observedAt:4,receivedAt:4},two={teamId:"C",stationId:"b",observedAt:4,receivedAt:4};
 const missing=base.choose(view,es,42);eq(p.choose(view,es,42),missing);
 eq(p.choose({...view,publishedLocations:[{...one,observedAt:1}]},es,42),missing);
 eq(p.choose({...view,publishedLocations:[one,{...one,stationId:"b"}]},es,42),missing);
 const v={...view,publishedLocations:[one,two]},choice=p.choose(v,es,42);
 eq(choice.actionId,"c");eq(choice.rng,missing.rng);
 const single=p.choose({...view,publishedLocations:[one]},es,42);if(!["b","c"].includes(single.actionId))throw Error("single");
 eq(p.choose({...v,hidden:{hunter:"d"},publishedLocations:[two,one]},[...es].reverse(),42),choice);
 let rejected=false;try{p.choose({...v,publishedLocations:[{...one,receivedAt:5}]},es,42);}catch{rejected=true;}eq(rejected,true);
 rejected=false;try{p.choose(v,[...es.slice(0,2),{...es[2],stationId:"d"}],42);}catch{rejected=true;}eq(rejected,true);
 rejected=false;try{p.choose({...view,role:"hunter"},es,42);}catch{rejected=true;}eq(rejected,true);
 return {checks:9,passed:9,missing,single,two:choice};
}
console.log(JSON.stringify(selfTest(createP03Runner,createP02)));
