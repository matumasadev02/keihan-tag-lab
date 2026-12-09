import {createRoutingEngine} from '../routing/earliest-arrival.mjs';
import {validatePosition} from './contract.mjs';
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
// Absolute-clock candidate generator. Do not reset E2 phases at an inning
// boundary. No committed movement, encounter or mission evidence here.
export function createBoardActions(board){
  const input=structuredClone(board.input);
  createRoutingEngine(input);
  const stations=new Set(input.stations),competition=new Set(board.competitionStations);
  if(board.kind!=='synthetic-board-input'||!competition.size||competition.size!==board.competitionStations.length||
    [...competition].some(s=>!stations.has(s)))throw new TypeError('board competition scope');
  const departures=new Map(input.stations.map(s=>[s,[]])),walks=new Map(input.stations.map(s=>[s,[]]));
  for(const tr of input.trips)for(const [i,s] of tr.stops.entries())if(s.canBoard&&i+1<tr.stops.length)
    departures.get(s.stationId).push({tr,i,s});
  for(const w of input.walks)walks.get(w.fromStationId).push(w);
  for(const rows of departures.values())rows.sort((a,b)=>a.s.departure-b.s.departure||cmp(a.tr.tripId,b.tr.tripId));
  function candidates({position,context,at,start,cap,waitSeconds}){
    if(!validatePosition(position)||position.mode!=='station'||!stations.has(position.stationId)||
      ![at,start,cap,waitSeconds].every(tick)||!waitSeconds||start>at||at>=cap||cap>input.horizon||
      position.readyAt>at||!context||!['initial','walk','alight'].includes(context.kind)||
      !tick(context.arrivedAt)||context.arrivedAt<start||context.arrivedAt>at||
      (context.kind==='alight'?(typeof context.platformId!=='string'||!context.platformId):Object.hasOwn(context,'platformId')))
      throw new TypeError('board decision boundary');
    const from=position.stationId;
    const rows=departures.get(from);
    const next=rows.find(x=>x.s.departure>at)?.s.departure??cap;
    const options=[{hint:{actionId:'wait',kind:'wait',destination:null},readyAt:Math.min(cap,next,at+Math.min(waitSeconds,cap-at)),stationId:from,plan:[]}];
    for(const w of walks.get(from)){
      if(w.duration>cap-at)continue;
      options.push({hint:{actionId:JSON.stringify(['walk',w.linkId]),kind:'route-query',destination:w.toStationId},
        readyAt:at+w.duration,stationId:w.toStationId,plan:[{kind:'walk',linkId:w.linkId,from,to:w.toStationId,start:at,end:at+w.duration}]});
    }
    for(const {tr,i,s} of rows){
      if(s.departure<at)continue;
      if(s.departure>at)break;
      const b=context.kind==='initial'?input.buffers.initial:context.kind==='walk'?input.buffers.walk:
        context.platformId===s.platformId?input.buffers.samePlatform:input.buffers.differentPlatform;
      if(at-context.arrivedAt<b)continue;
      const plan=[];
      for(let j=i+1;j<tr.stops.length;j++){
        const prev=tr.stops[j-1],dest=tr.stops[j];
        if(dest.arrival>cap)break;
        plan.push(j===i+1?{kind:'board',tripId:tr.tripId,serviceId:tr.serviceId,fromIndex:i,toIndex:j,from,to:dest.stationId,start:at,departure:at,end:dest.arrival,requiredBuffer:0}:
          {kind:'continue',tripId:tr.tripId,fromIndex:j-1,toIndex:j,from:prev.stationId,to:dest.stationId,start:prev.arrival,departure:prev.departure,end:dest.arrival});
        if(!dest.canAlight)continue;
        options.push({hint:{actionId:JSON.stringify(['rail',tr.tripId,i,j]),kind:'route-query',destination:dest.stationId},
          readyAt:dest.arrival,stationId:dest.stationId,plan:[...plan.map(a=>({...a})),{kind:'alight',tripId:tr.tripId,stopIndex:j,station:dest.stationId,platform:dest.platformId,start:dest.arrival,end:dest.arrival}]});
      }
    }
    return options.sort((a,b)=>cmp(a.hint.actionId,b.hint.actionId));
  }
  // Competition membership is not a facility/encounter/location proof.
  function competitionEligible(position){
    return validatePosition(position)&&['station','waiting','transfer'].includes(position.mode)&&competition.has(position.stationId);
  }
  return Object.freeze({candidates,competitionEligible});
}
