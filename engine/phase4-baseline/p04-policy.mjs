import {policyInput} from './contract.mjs';
// Fixed main-mission research policy. Only the runner's own confirmed
// objective and legal candidate estimates are supplied; no opponent truth.
// A prediction is never evidence of a visit.
export function chooseP04({input,estimates,rng,objective,fallback}){
  const view=policyInput(input);
  if(view.role!=='runner'||typeof fallback?.choose!=='function')throw new TypeError('P04 runner');
  // Always validate estimates and consume the same single policy draw.
  const base=fallback.choose(view,estimates,rng);
  if(objective===null)return base;
  if(!objective||Object.keys(objective).length!==3)throw new TypeError('P04 objective');
  const {kind,sampleAt,stationId,stationIds}=objective;
  const multi=kind==='research-station-choice';
  const west=kind==='fixed-west-visit';
  if(west?sampleAt!==2||typeof objective.verified!=='boolean':
    (multi?(!Array.isArray(stationIds)||stationIds.length!==2||new Set(stationIds).size!==2||stationIds.some(s=>typeof s!=='string'||!s)):(kind!=='fixed-station-visit'||typeof stationId!=='string'||!stationId))||!Number.isSafeInteger(sampleAt)||sampleAt<=0)
    throw new TypeError('P04 objective');
  if((west&&!objective.verified)||view.at>=sampleAt)return base;
  const target=station=>west?['a','b'].includes(station):multi?stationIds.includes(station):station===stationId;
  const hints=new Map(view.actionHints.map(h=>[h.actionId,h]));
  // Prefer a target destination ready by the sample boundary,
  // or a wait there that covers that boundary. The scheduler still
  // checks actual station presence and generates any evidence.
  const best=estimates.filter(e=>target(e.stationId)&&
    (e.readyAt<=sampleAt||
      (hints.get(e.actionId).kind==='wait'&&e.readyAt>=sampleAt)))
    .sort((a,b)=>a.readyAt-b.readyAt||(a.actionId<b.actionId?-1:a.actionId>b.actionId?1:0));
  if(!best.length)return base;
  const tied=best.filter(e=>e.readyAt===best[0].readyAt);
  return {rng:base.rng,actionId:tied[Math.floor(base.rng/4294967296*tied.length)].actionId};
}
