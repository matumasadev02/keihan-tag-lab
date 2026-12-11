// Research-only finite four-station station-ready fixture. Not a live state estimator.
// Public roots must be externally fixed and exhaustive for this fixture; no secret state input.
// Targets and traversable actions are synthetic, pre-permitted by the fixture; not real safety evidence.
export function commonVisits({at,start=0,deadline,cap,stations,roots,observation=null,targets,actions,waitSeconds=1,maxStations=4}){
  const tick=x=>Number.isSafeInteger(x)&&x>=0;
  const stationSet=new Set(stations);
  if(![at,start,deadline,cap,waitSeconds].every(tick)||start>at||at>=deadline||deadline>=cap||!waitSeconds||
     stationSet.size!==stations.length||![4,16,32,59].includes(maxStations)||stations.length<4||stations.length>maxStations||!Array.isArray(roots)||!Array.isArray(targets)||
     new Set(targets).size!==targets.length||targets.some(x=>!stationSet.has(x))||
     typeof actions?.candidates!=='function')throw new TypeError('fixture scope');
  if(observation!==null&&(!tick(observation.observedAt)||observation.observedAt>at||
    !Array.isArray(observation.stations)||!observation.stations.length||
    observation.stations.some(x=>!stationSet.has(x))))throw new TypeError('fixture observation');
  const ordered=[...targets].sort();
  for(const root of roots){
    const c=root?.context;
    if(!stationSet.has(root?.stationId)||!c||!['initial','walk','alight'].includes(c.kind)||
      !tick(c.arrivedAt)||c.arrivedAt>at||
      (c.kind==='alight'?(typeof c.platformId!=='string'||!c.platformId):Object.hasOwn(c,'platformId')))
      throw new TypeError('fixture root');
  }
  // Only a contemporaneous, trusted station observation can prune this fixture.
  // A stale observation is deliberately ignored; no secret state is consulted.
  const possible=roots.filter(s=>!observation||observation.observedAt!==at||
    observation.stations.includes(s.stationId));
  if(!possible.length)return {kind:'unknown',candidates:[]};
  let shared=new Set(ordered);
  for(const root of possible){
    const seen=new Set(), reached=new Set(), todo=[{stationId:root.stationId,at,context:{...root.context}}];
    for(let i=0;i<todo.length;i++){
      const s=todo[i],key=JSON.stringify([s.stationId,s.at,s.context.kind,s.context.arrivedAt,s.context.platformId??null]);
      if(seen.has(key))continue;
      seen.add(key);reached.add(s.stationId);
      if(s.at===deadline)continue;
      const rows=actions.candidates({position:{mode:'station',stationId:s.stationId,readyAt:s.at},
        context:{...s.context},at:s.at,start,cap:deadline,waitSeconds});
      for(const row of rows){
        if(!stationSet.has(row.stationId)||!tick(row.readyAt)||row.readyAt<=s.at||row.readyAt>deadline||
          !Array.isArray(row.plan))throw new TypeError('invalid fixture action');
        const last=row.plan.at(-1);
        let context;
        if(!last){
          if(row.stationId!==s.stationId||row.hint?.kind!=='wait')throw new TypeError('invalid wait');
          context={...s.context};
        }else if(last.kind==='walk'){
          if(last.to!==row.stationId||last.end!==row.readyAt)throw new TypeError('invalid walk');
          context={kind:'walk',arrivedAt:row.readyAt};
        }else if(last.kind==='alight'){
          if(last.station!==row.stationId||last.end!==row.readyAt||typeof last.platform!=='string'||!last.platform)
            throw new TypeError('invalid alight');
          context={kind:'alight',arrivedAt:row.readyAt,platformId:last.platform};
        }else throw new TypeError('unsupported fixture action');
        todo.push({stationId:row.stationId,at:row.readyAt,context});
      }
    }
    shared=new Set([...shared].filter(x=>reached.has(x)));
  }
  return {kind:shared.size?'candidate-set':'no-common-candidate',candidates:[...shared]};
}
