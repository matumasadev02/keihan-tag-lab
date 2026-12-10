// Research-only own-position finite-depth comparator. No opponent state or actual evidence.
// The scheduler must supply own permitted context and a legal baseline choice.
// This prototype is not wired into normal matches; fixed synthetic target only.
export function finiteDepthVisit({root,at,deadline,cap,target,actions,maxDepth,maxNodes,waitSeconds=1,fallbackActionId}){
 const tick=x=>Number.isSafeInteger(x)&&x>=0;
 if(![at,deadline,cap,maxDepth,maxNodes,waitSeconds].every(tick)||at>=deadline||deadline>=cap||
    !maxDepth||!maxNodes||!waitSeconds||typeof root?.stationId!=='string'||!root.context||
    typeof target!=='string'||typeof actions?.candidates!=='function')throw new TypeError('search fixture');
 const candidates=s=>actions.candidates({position:{mode:'station',stationId:s.stationId,readyAt:s.at},context:{...s.context},
   at:s.at,start:0,cap:deadline,waitSeconds});
 const start={stationId:root.stationId,context:{...root.context},at};
 const first=candidates(start);
 if(!first.some(r=>r.hint?.actionId===fallbackActionId))throw new TypeError('fallback must be legal');
 const fallback=(reason,expanded)=>({actionId:fallbackActionId,reason,expanded});
 if(root.stationId===target)return fallback('already-present',0);
 const cmp=(a,b)=>a<b?-1:a>b?1:0;
 const next=(row,s)=>{
   if(!tick(row.readyAt)||row.readyAt<=s.at||row.readyAt>deadline||!Array.isArray(row.plan)||typeof row.stationId!=='string')throw new TypeError('search candidate');
   const last=row.plan.at(-1);
   const context=!last?{...s.context}:last.kind==='walk'?{kind:'walk',arrivedAt:row.readyAt}:
     last.kind==='alight'?{kind:'alight',arrivedAt:row.readyAt,platformId:last.platform}:null;
   if(!context||(!last&&(row.stationId!==s.stationId||row.hint?.kind!=='wait')))throw new TypeError('search transition');
   return {stationId:row.stationId,at:row.readyAt,context};
 };
 const todo=first.map(row=>({s:next(row,start),first:row.hint.actionId,depth:1})).sort((a,b)=>cmp(a.first,b.first));
 const seen=new Set();let expanded=0,best=null;
 for(let i=0;i<todo.length;i++){
   const n=todo[i],s=n.s,key=JSON.stringify([n.first,n.depth,s.stationId,s.at,s.context.kind,s.context.arrivedAt,s.context.platformId??null]);
   if(seen.has(key))continue;
   if(expanded===maxNodes)return fallback('budget-exhausted',expanded);
   seen.add(key);expanded++;
   if(s.stationId===target){
     if(!best||s.at<best.at||s.at===best.at&&cmp(n.first,best.first)<0)best={at:s.at,first:n.first};
     continue;
   }
   if(n.depth===maxDepth||s.at===deadline)continue;
   for(const row of candidates(s))todo.push({s:next(row,s),first:n.first,depth:n.depth+1});
 }
 return best?{actionId:best.first,reason:'bounded-visit',estimatedArrival:best.at,expanded}:fallback('no-visit-in-bound',expanded);
}
