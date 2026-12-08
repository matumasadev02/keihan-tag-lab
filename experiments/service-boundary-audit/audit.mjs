import {compilePeriodicDirections} from "../../engine/routing/periodic-schedule.mjs";
export function audit(graph,hankyu){
 const directions=compilePeriodicDirections(graph,hankyu);
 const rows=directions.filter(d=>["forward","outbound"].includes(d.directionId)).map(d=>({
 company:d.company,service:d.serviceId,grade:d.grade,
 boardTerminals:[d.boardStops[0],d.boardStops.at(-1)],boardStops:d.boardStops.length,
 physicalStops:d.physicalStops?.length??null,scope:d.physicalScope
 }));
 if(rows.length*2!==directions.length)throw Error("direction count mismatch");
 const counts={};
 for(const r of rows){
  const c=counts[r.company]??={services:0,knownStopOrder:0,projectionOnly:0};
  c.services++;
  if(r.scope==="known-stop-order-only"&&r.physicalStops!==null)c.knownStopOrder++;
  else if(r.scope==="board-projection-only"&&r.physicalStops===null)c.projectionOnly++;
  else throw Error("unknown physical scope");
 }
 return {services:rows.length,directions:directions.length,counts,rows};
}
