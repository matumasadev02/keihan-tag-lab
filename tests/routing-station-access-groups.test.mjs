import test from "node:test";
import assert from "node:assert/strict";
import {compareAccessGroups} from "../experiments/board-station-access/compare-groups.mjs";
import {createRoutingEngine} from "../engine/routing/earliest-arrival.mjs";
const trip=(tripId,stops)=>({tripId,serviceId:"s",stops:stops.map(([stationId,t])=>({stationId,platformId:"p",arrival:t,departure:t,canBoard:true,canAlight:true}))});
const input=trips=>({horizon:120,stations:["A","B","C","D"],buffers:{initial:0,walk:0,samePlatform:0,differentPlatform:0},trips,walks:[]});
function verify(g,groups){
 const result=compareAccessGroups(g,groups,0);
 for(const row of result.results){
  const locked=new Set(row.stations),ids=g.stations.filter(s=>!locked.has(s)),base=createRoutingEngine(g),engine=createRoutingEngine({...g,trips:g.trips.map(t=>({...t,stops:t.stops.map(s=>locked.has(s.stationId)?{...s,canBoard:false,canAlight:false}:s)}))});
  let unchanged=0,worsened=0,lost=0,alreadyUnreachable=0,maxDelaySeconds=0;const changes=[];
  for(const origin of ids)for(const destination of ids)if(origin!==destination){
   const q={origin,destination,startTime:0},a=base.earliestArrival(q)?.elapsedSeconds??null,b=engine.earliestArrival(q)?.elapsedSeconds??null;
   if(a===null)alreadyUnreachable++;
   else if(b===null){lost++;changes.push({origin,destination,baseline:a,locked:b});}
   else if(a===b)unchanged++;
   else{worsened++;maxDelaySeconds=Math.max(maxDelaySeconds,b-a);changes.push({origin,destination,baseline:a,locked:b});}
  }
  assert.deepEqual({unchanged:row.unchanged,worsened:row.worsened,lost:row.lost,alreadyUnreachable:row.alreadyUnreachable,maxDelaySeconds:row.maxDelaySeconds,changes:row.changes},{unchanged,worsened,lost,alreadyUnreachable,maxDelaySeconds,changes});
  assert.equal(row.witnessUnchanged+row.rerunPairs+row.unreachableByMonotonicity,row.comparedPairs);
 }
 return result.results;
}
test("through riding survives a simultaneous lock",()=>{
 const [row]=verify(input([trip("through",[["A",0],["B",10],["C",20],["D",30]])]),[{name:"BC",stations:["B","C"]}]);
 assert.equal(row.witnessUnchanged,1);assert.equal(row.lost,0);
});
test("individually unchanged common OD may become unreachable when both transfer alternatives are locked",()=>{
 const g=input([trip("ab",[["A",0],["B",10]]),trip("bd",[["B",10],["D",20]]),trip("ac",[["A",0],["C",10]]),trip("cd",[["C",10],["D",20]])]);
 const rows=verify(g,[{name:"B",stations:["B"]},{name:"C",stations:["C"]},{name:"BC",stations:["B","C"]}]);
 assert.equal(rows[0].changes.some(x=>x.origin==="A"&&x.destination==="D"),false);
 assert.equal(rows[1].changes.some(x=>x.origin==="A"&&x.destination==="D"),false);
 assert.deepEqual(rows[2].changes,[{origin:"A",destination:"D",baseline:20,locked:null}]);
});
test("reject invalid groups and walking-linked candidates",()=>{
 const g=input([]);
 assert.throws(()=>compareAccessGroups(g,[{name:"bad",stations:["B","B"]}],0),/invalid group/);
 assert.throws(()=>compareAccessGroups({...g,walks:[{linkId:"ab",fromStationId:"A",toStationId:"B",duration:5}]},[{name:"B",stations:["B"]}],0),/walking-linked/);
});
