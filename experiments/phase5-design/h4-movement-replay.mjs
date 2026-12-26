// Read-only audit. Replay each team's movement from its configured start.
// Use timetable rows, not engine state transitions or policy choices.
import assert from 'node:assert/strict';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {auditTrace} from './h4-development-audit.mjs';

export function timetable(table,wait){
 const departures=new Map(table.stations.map(s=>[s,[]]));
 for(const trip of table.trips)trip.stops.forEach((s,i)=>{
   if(s.canBoard&&i+1<trip.stops.length)departures.get(s.stationId).push({trip,i,s});
 });
 return function moves({station,at,context},cap){
   const out=new Map();
   let next=Math.min(at+wait,cap);
   for(const {trip,i,s} of departures.get(station)){
     if(s.departure>at)next=Math.min(next,s.departure);
     if(s.departure!==at)continue;
     const buffer=context.kind==='alight'?
       (context.platformId===s.platformId?'samePlatform':'differentPlatform'):context.kind;
     if(at-context.arrivedAt<table.buffers[buffer])continue;
     for(let j=i+1;j<trip.stops.length;j++){
       const dest=trip.stops[j];
       if(dest.arrival>cap)break;
       if(dest.canAlight)out.set(JSON.stringify(['rail',trip.tripId,i,j]),{
         station:dest.stationId,at:dest.arrival,
         context:{kind:'alight',platformId:dest.platformId,arrivedAt:dest.arrival}});
     }
   }
   for(const w of table.walks)if(w.fromStationId===station&&at+w.duration<=cap){
     out.set(JSON.stringify(['walk',w.linkId]),{station:w.toStationId,at:at+w.duration,
       context:{kind:'walk',arrivedAt:at+w.duration}});
   }
   out.set('wait',{station,at:next,context});
   return out;
 };
}

// Follow every feasible first action until the last valid visit tick.
// A fallback singleton cannot establish the policy's choice independently.
export function reachable(moves,state,options,targets,limit,budget){
 if(targets.includes(state.station))return ['wait'];
 const ids=[];
 let visited=0;
 for(const [id,dest] of options){
   if(dest.at>limit)continue;
   const pending=[dest],seen=new Set();
   let found=false;
   while(pending.length){
     const node=pending.pop(),key=JSON.stringify(node);
     if(seen.has(key))continue;
     seen.add(key);
     if(++visited>budget)return null;
     if(targets.includes(node.station)){found=true;continue;}
     if(node.at<limit)for(const child of moves(node,limit).values())pending.push(child);
   }
   if(found)ids.push(id);
 }
 return ids.length?ids.sort():null;
}

export function replay(id,condition,match,{visitVerified=true,split='development'}={}){
 const previous=auditTrace(id,condition,match,split);
 const g=planGroups(split).find(x=>x.id===id);
 const {board,clock,starts,researchLoop:r}=settingsForCondition(g,condition);
 assert.equal(match.scenario.encounter,'verified');
 assert.equal(typeof visitVerified,'boolean');
 assert.equal(match.scenario.visitVerified,visitVerified);
 assert.deepEqual(match.manifest.starts,starts);
 const moves=timetable(board.input,clock.waitSeconds);
 let checked=0,active=0,fallback=0;
 for(const [index,t] of match.h4Trace.entries()){
   const b=match.result.boardInnings[index];
   const teams=[...'ABC'].slice(0,g.teamCount);
   assert(teams.includes(t.runner));
   const hunters=teams.filter(x=>x!==t.runner);
   assert.deepEqual(b.hunters,hunters);
   const stations=[...starts.hunters];
   if(g.teamCount===3&&t.runner==='B')stations.reverse();
   const initial=team=>({station:team===t.runner?starts.runner:stations[hunters.indexOf(team)],
     at:t.start,context:{kind:'initial',arrivedAt:t.start}});
   const states=new Map(teams.map(team=>[team,initial(team)]));
   const targets=b.researchProposalTrace?.proposal?.stationIds;
   const issue=t.start+r.issueOffset,limit=t.start+r.deadlineOffset-1;
   let achieved=false;
   const runnerRows=b.runnerAvoidanceActions;
   let runnerIndex=0;
   for(const d of t.decisions){
     const state=states.get(d.team);
     assert.equal(state.at,d.at,'decision time');
     assert.deepEqual(d.context,state.context,'transfer context');
     assert.deepEqual(d.input.ownPosition,{mode:'station',stationId:state.station,readyAt:d.at},'station');
     const options=moves(state,t.cap);
     assert.deepEqual([...options.keys()].sort(),d.legalIds);
     const next=options.get(d.actionId);
     assert(next&&next.at>state.at);
     if(d.team===t.runner){
       const a=runnerRows[runnerIndex++];
       assert.deepEqual([a.at,a.team,a.actionId,a.allowedIds],[d.at,d.team,d.actionId,d.allowedIds]);
       const issued=!!targets&&d.at>=issue;
       if(visitVerified&&issued&&d.at>issue&&d.at<=limit&&targets.includes(state.station))achieved=true;
       const mission=issued&&!achieved&&d.at<limit;
       assert.equal(a.missionActive,mission,'mission activity');
       if(issued){
         assert.equal(d.objective.sampleAt,limit);
         assert.deepEqual(d.objective.stationIds??[d.objective.stationId],targets);
       }else assert.equal(d.objective,null);
       const ids=mission?reachable(moves,state,options,targets,limit,r.maxStates):d.legalIds;
       if(mission)active++;
       if(ids)assert.deepEqual(d.allowedIds,ids,'mission-compatible choices');
       else {assert.equal(d.allowedIds.length,1);fallback++;}
       // During a wait the runner remains at the station even without a new decision.
       if(visitVerified&&targets&&d.actionId==='wait'&&Math.max(d.at,issue+1)<=Math.min(next.at,limit)
          &&targets.includes(state.station))achieved=true;
     }
     states.set(d.team,next);
     checked++;
   }
   assert.equal(runnerIndex,runnerRows.length);
   for(const s of states.values())assert(s.at>=t.terminalEvent.at,'missing decision before stop');
 }
 const unverified=previous.unverified.filter(x=>x!=='position/context replay'&&x!=='mission-compatible subset');
 if(fallback)unverified.push('runner fallback policy');
 return {...previous,checked,active,fallback,unverified};
}
