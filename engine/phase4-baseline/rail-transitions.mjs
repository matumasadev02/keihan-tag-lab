import {createRoutingEngine} from '../routing/earliest-arrival.mjs';
const hold=reason=>({kind:'hold',reason});
// The route candidate is only a proposal. All committed rail transitions
// are checked against the fixed synthetic timetable and actual clock.
export function createRailTransitions(input){
  createRoutingEngine(input); // reuse validation of the public timetable
  const trips=new Map(input.trips.map(t=>[t.tripId,structuredClone(t)]));
  function board({stationId,at,readyAt,action}){
    const tr=trips.get(action?.tripId),s=tr?.stops[action?.fromIndex],n=tr?.stops[action?.fromIndex+1];
    if(action?.kind!=='board'||!s||!n||!s.canBoard||s.stationId!==stationId||
       action.from!==s.stationId||action.to!==n.stationId||action.toIndex!==action.fromIndex+1||
       action.departure!==s.departure||action.end!==n.arrival)return hold('invalid-board');
    if(!Number.isSafeInteger(at)||!Number.isSafeInteger(readyAt)||at<0||readyAt<0)return hold('invalid-clock');
    if(at>s.departure||readyAt>s.departure)return {kind:'missed-transfer',position:{mode:'station',stationId,readyAt:Math.max(at,readyAt)}};
    if(at!==s.departure||at<readyAt)return hold('not-departure');
    return {kind:'committed',position:{mode:'on-train',tripId:tr.tripId,fromStationId:s.stationId,toStationId:n.stationId,arrivalAt:n.arrival}};
  }
  function arrive({position,at,action}){
    const tr=trips.get(position?.tripId),i=tr?.stops.findIndex(s=>s.stationId===position.toStationId),s=tr?.stops[i],prev=tr?.stops[i-1];
    if(position?.mode!=='on-train'||!prev||!s||prev.stationId!==position.fromStationId||position.arrivalAt!==s.arrival||at!==s.arrival||
       action?.tripId!==tr.tripId)return hold('invalid-arrival');
    if(action.kind==='alight'){
      if(!s.canAlight||action.stopIndex!==i||action.station!==s.stationId||action.start!==at||action.end!==at)return hold('invalid-alight');
      return {kind:'alighted',position:{mode:'station',stationId:s.stationId,readyAt:at},
        context:{kind:'alight',platformId:s.platformId,arrivedAt:at}};
    }
    const n=tr.stops[i+1];
    if(action.kind!=='continue'||!n||action.fromIndex!==i||action.toIndex!==i+1||action.from!==s.stationId||action.to!==n.stationId||
      action.start!==at||action.departure!==s.departure||action.end!==n.arrival)return hold('invalid-continuation');
    // The passenger stays aboard during dwell; no station-presence evidence.
    return {kind:'committed',position:{mode:'on-train',tripId:tr.tripId,fromStationId:s.stationId,toStationId:n.stationId,arrivalAt:n.arrival}};
  }
  return Object.freeze({board,arrive});
}
