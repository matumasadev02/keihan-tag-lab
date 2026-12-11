import {pathToFileURL} from 'node:url';
import {compareVisitFixtures} from './visit-paired-integration.mjs';
export function runVisitMatrix(){
 const stations=['a','b','c','d'];
 const stop=(stationId,at,canBoard,canAlight)=>({stationId,arrival:at,departure:at,canBoard,canAlight,platformId:'p'});
 const board={kind:'synthetic-board-input',input:{horizon:20,stations,trips:[
  {tripId:'t',serviceId:'t',stops:[stop('a',3,true,false),stop('b',5,false,true)]},
  {tripId:'u',serviceId:'u',stops:[stop('b',6,true,false),stop('c',8,false,true)]}
 ],walks:[{linkId:'ad',fromStationId:'a',toStationId:'d',duration:2}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}},competitionStations:stations};
 const cases=[];
 for(const [startStation,target,sampleAt] of [['a','c',8],['a','c',7],['b','c',8],['d','c',8]])
  for(const seed of [100004,100005])for(const maxNodes of [1,1000])
   cases.push({id:JSON.stringify([startStation,target,sampleAt,seed,maxNodes]),startStation,target,sampleAt,seed,maxNodes,maxDepth:8});
 const report=compareVisitFixtures({board,cap:12,cases});
 const achieved={P02:report.results.filter(r=>r.control.achieved).length,C1:report.results.filter(r=>r.treatment.achieved).length};
 return {schema:'phase5-visit-matrix-v1',board,cap:12,cases,achieved,...report};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runVisitMatrix(),null,2));
