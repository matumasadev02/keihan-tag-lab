// Read-only private trace audit. Recompute from the timetable, not the candidate generator.
import assert from 'node:assert/strict';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';

function hints(table,d,start,cap){
 const {at,context:c,input:{ownPosition:p}}=d;
 assert.equal(p.mode,'station');
 assert.deepEqual(Object.keys(p).sort(),['mode','readyAt','stationId']);
 assert(table.stations.includes(p.stationId)&&start<=p.readyAt&&p.readyAt<=at);
 assert(['initial','walk','alight'].includes(c.kind)&&start<=c.arrivedAt&&c.arrivedAt<=at);
 const rows=[{actionId:'wait',kind:'wait',destination:null}];
 const add=(id,destination)=>rows.push({actionId:JSON.stringify(id),kind:'route-query',destination});
 for(const w of table.walks)if(w.fromStationId===p.stationId&&at+w.duration<=cap)
   add(['walk',w.linkId],w.toStationId);
 for(const trip of table.trips)for(const [i,s] of trip.stops.entries()){
   if(s.stationId!==p.stationId||!s.canBoard||s.departure!==at)continue;
   const key=c.kind==='alight'?(c.platformId===s.platformId?'samePlatform':'differentPlatform'):c.kind;
   if(c.arrivedAt+table.buffers[key]>at)continue;
   for(let j=i+1;j<trip.stops.length;j++){
     const dest=trip.stops[j];
     if(dest.canAlight&&dest.arrival<=cap)add(['rail',trip.tripId,i,j],dest.stationId);
   }
 }
 return rows.sort((a,b)=>a.actionId<b.actionId?-1:a.actionId>b.actionId?1:0);
}

export function checkStop(t,outcome){
 const {at,kind}=t.terminalEvent;
 assert(['cap','safety','capture-receipt'].includes(kind)&&at>=t.start&&at<=t.cap);
 if(t.safetyTick!==null&&t.safetyTick<=at){
   assert.equal(kind,'safety');assert.equal(at,t.safetyTick);
 }
 if(kind==='safety')assert.equal(at,t.safetyTick);
 if(kind==='cap')assert.equal(at,t.cap);
 const eligible=t.records.filter(r=>r.payload.classification==='eligible');
 assert(!eligible.some(r=>r.receivedAt<at));
 if(kind==='capture-receipt'){
   assert(at<t.cap&&eligible.some(r=>r.receivedAt===at&&r.occurredAt<=at));
 }
 if(outcome?.reason==='capture'){
   assert(eligible.some(r=>r.occurredAt===outcome.terminal&&(kind==='cap'||r.receivedAt<=at)));
 }
 for(const d of t.decisions)assert(d.at>=t.start&&d.at<at);
 for(const tick of [...t.mainNotices.map(x=>x.tick),...t.regionNotices.map(x=>x.slot),
   ...t.hunterNotices.map(x=>x.frame.slot),...t.generatedNotices.map(x=>x.receipt)])
   assert(tick>=t.start&&tick<at);
}

export function auditTrace(id,condition,match,split='development'){
 const g=planGroups(split).find(x=>x.id===id);
 assert(g&&g.conditions.some(x=>x.catalogueMode===condition.catalogueMode&&x.hunterMode===condition.hunterMode));
 const {board,clock}=settingsForCondition(g,condition);
 const {scenario,manifest,h4Trace,result}=match;
 assert.equal(scenario.seed,g.seed);assert.equal(scenario.teamCount,g.teamCount);
 assert.deepEqual(scenario.researchControls,g.controls);
 assert.deepEqual(manifest.sourceHashes,board.sourceHashes);
 for(const k of ['catalogueMode','hunterMode'])assert.equal(manifest.researchLoop[k],condition[k]);
 assert(h4Trace.length&&h4Trace.length===result.boardInnings.length);
 let decisions=0;
 for(const [j,t] of h4Trace.entries()){
   const b=result.boardInnings[j];
   for(const k of ['inning','runner','start','records','regionNotices','hunterNotices','mainNotices'])
     assert.deepEqual(t[k],b[k]);
   assert.equal(t.cap,b.start+clock.T);
   assert.equal(t.safetyTick,scenario.safetyAt===null?null:b.start+scenario.safetyAt);
   assert.deepEqual(t.terminalEvent,b.events.at(-1));
   const outcome=result.innings.find(i=>i.inning===t.inning);
   if(result.kind==='normal')assert(outcome);
   checkStop(t,outcome);
   assert.equal(result.timeline.find(e=>e.kind==='stop'&&e.inning===t.inning)?.at,t.terminalEvent.at);
   if(outcome?.reason==='capture'){
     const close=result.timeline.find(e=>e.kind==='close'&&e.inning===t.inning);
     assert(t.records.some(r=>r.payload.classification==='eligible'&&
       r.occurredAt===outcome.terminal&&r.receivedAt<=close.at));
   }
   const actions=b.events.filter(e=>e.kind==='action');
   assert.equal(t.decisions.length,actions.length);
   const rng=new Map();
   for(const [i,d] of t.decisions.entries()){
     const {team,at,actionId}=actions[i],runner=team===t.runner;
     assert(runner||b.hunters.includes(team));
     assert.deepEqual([d.team,d.at,d.actionId],[team,at,actionId]);
     const actionHints=hints(board.input,d,t.start,t.cap);
     assert.deepEqual(d.legalIds,actionHints.map(x=>x.actionId));
     assert(d.allowedIds.includes(actionId)&&d.allowedIds.every(x=>d.legalIds.includes(x)));
     if(!runner){assert.deepEqual(d.allowedIds,d.legalIds);assert.equal(d.objective,null);}
     if(rng.has(team))assert.equal(d.rngBefore,rng.get(team));
     rng.set(team,d.rngAfter);
     const frames=runner?[]:t.regionNotices.filter(x=>x.slot<=at);
     assert.equal(d.regionPrefix,frames.length);
     assert.equal(d.hunterPrefix,runner?t.hunterNotices.filter(x=>x.frame.slot<=at).length:0);
     const mainNotices=t.mainNotices.filter(x=>x.tick<=at&&x.recipients.includes(team))
       .map(({recipients,...notice})=>notice);
     assert.deepEqual(d.input,{version:'phase4-step1-v1',teamId:team,at,
       role:runner?'runner':'hunter',ownPosition:d.input.ownPosition,publishedLocations:[],
       actionHints,mainNotices,regionNotices:frames.slice(-1)});
     decisions++;
   }
 }
 return {id,condition,decisions,innings:h4Trace.length,authorization:false,finalLocked:true,
   decision:'hold',unverified:['position/context replay','mission-compatible subset',
     'secret-state counterfactuals','settlement after receipt','notice content provenance']};
}
