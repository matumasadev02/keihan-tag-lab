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
  if(!objective||Object.keys(objective).length!==3||objective.kind!=='fixed-west-visit'||
    objective.sampleAt!==2||typeof objective.verified!=='boolean')throw new TypeError('P04 objective');
  if(!objective.verified||view.at>=objective.sampleAt)return base;
  const west=s=>['a','b'].includes(s);
  const hints=new Map(view.actionHints.map(h=>[h.actionId,h]));
  // Conservative: a west destination ready by the sample boundary,
  // or a wait at west that covers that boundary. The scheduler still
  // checks actual station presence and generates any evidence.
  const best=estimates.filter(e=>west(e.stationId)&&
    (e.readyAt<=objective.sampleAt||
      (hints.get(e.actionId).kind==='wait'&&view.at<objective.sampleAt&&e.readyAt>=objective.sampleAt)))
    .sort((a,b)=>a.readyAt-b.readyAt||(a.actionId<b.actionId?-1:a.actionId>b.actionId?1:0));
  if(!best.length)return base;
  const tied=best.filter(e=>e.readyAt===best[0].readyAt);
  return {rng:base.rng,actionId:tied[Math.floor(base.rng/4294967296*tied.length)].actionId};
}
