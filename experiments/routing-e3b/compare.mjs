// E3b: E3a comparison extended for query-local walking caps; no engine change.
import {createRoutingEngine} from "../../engine/routing/earliest-arrival.mjs";

export function compareScenario(input, startTime, deadlineSeconds = [1800,3600], walkLimits = {}) {
  if (!Number.isSafeInteger(startTime) || startTime < 0 || startTime > input.horizon ||
      !Array.isArray(deadlineSeconds) || Array.from(deadlineSeconds).some(x => !Number.isSafeInteger(x) || x < 0)) throw new TypeError("invalid comparison time");
  if (!walkLimits || typeof walkLimits !== 'object' || Array.isArray(walkLimits) || Object.keys(walkLimits).some(k=>!['maxWalkStreak','maxWalkTotal'].includes(k)||!Number.isSafeInteger(walkLimits[k])||walkLimits[k]<0)) throw new TypeError('invalid walk limits');
  const engine = createRoutingEngine(input);
  const ids = [...input.stations].sort(), n = ids.length;
  const index = new Map(ids.map((id,i)=>[id,i]));
  // Relax the SAME finite service network: omit waiting, dwell, buffers and boarding
  // restrictions. Segment duration is departure-to-next-arrival, not departure-to-departure.
  const d = ids.map((_,i)=>ids.map((_,j)=>i===j?0:Infinity));
  const edge = (a,b,t) => {const i=index.get(a),j=index.get(b);d[i][j]=Math.min(d[i][j],t);};
  for (const t of input.trips) for (let k=1;k<t.stops.length;k++) {
    const a=t.stops[k-1],b=t.stops[k];edge(a.stationId,b.stationId,b.arrival-a.departure);
  }
  for (const w of input.walks) edge(w.fromStationId,w.toStationId,w.duration);
  for(let k=0;k<n;k++)for(let i=0;i<n;i++)for(let j=0;j<n;j++)d[i][j]=Math.min(d[i][j],d[i][k]+d[k][j]);
  const rows=[];
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(i!==j){
    const r=engine.earliestArrival({origin:ids[i],destination:ids[j],startTime,...walkLimits});
    const m0=Number.isFinite(d[i][j])?d[i][j]:null;
    if(r && (m0===null || r.elapsedSeconds<m0))throw Error("static relaxation violated");
    rows.push({origin:ids[i],destination:ids[j],m0,m2:r?.elapsedSeconds??null,
      metrics:r?.metrics??null,expandedLabels:r?.expandedLabels??null});
  }
  const total=rows.length, remaining=input.horizon-startTime;
  const stats=key=>{
    const a=rows.map(x=>x[key]).filter(x=>x!==null).sort((a,b)=>a-b);
    const q=p=>a[Math.ceil(a.length*p)-1]??null;
    return {reachable:a.length,unreachable:total-a.length,within:Object.fromEntries(deadlineSeconds.map(t=>[t,t<=remaining?a.filter(x=>x<=t).length:null])),p50:q(.5),p90:q(.9),p95:q(.95),max:a.at(-1)??null};
  };
  return {startTime,horizon:input.horizon,totalPairs:total,deadlines:deadlineSeconds,m0:stats("m0"),m2:stats("m2"),rows};
}
