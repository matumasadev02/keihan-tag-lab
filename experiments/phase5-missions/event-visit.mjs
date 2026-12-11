// Research-only sufficient visit test. Synchronized event boundaries preserve
// coarse own observations and common legal actions within each information set.
const stationary=s=>['station','waiting','transfer'].includes(s.mode);
const key=s=>JSON.stringify(s);
function advance(s,t){
 if(['waiting','transfer'].includes(s.mode)&&s.readyAt===t)return {mode:'station',stationId:s.stationId,context:s.context};
 if(['walking','on-train'].includes(s.mode)&&s.arrivalAt===t)return {mode:'station',stationId:s.toStationId,context:s.mode==='walking'?{kind:'walk',arrivedAt:t}:{kind:'alight',arrivedAt:t,platformId:s.platformId}};
 return s;
}
function choices(s,t,{actions,start,cap,waitSeconds}){
 if(s.mode!=='station')return [['continue-commitment',s]];
 return actions.candidates({position:{mode:'station',stationId:s.stationId,readyAt:t},context:s.context,at:t,start,cap,waitSeconds}).map(r=>{
   const last=r.plan.at(-1);
   const p=!last?{mode:'waiting',stationId:s.stationId,readyAt:r.readyAt,context:s.context}:last.kind==='walk'?
     {mode:'walking',fromStationId:s.stationId,toStationId:r.stationId,arrivalAt:r.readyAt}:
     {mode:'on-train',fromStationId:s.stationId,toStationId:r.stationId,arrivalAt:r.readyAt,platformId:last.platform};
   return [r.hint.actionId,p];
 });
}
export function verifyEventVisit({roots,at,start,cap,deadline,earliestVisitAt,targets,actions,waitSeconds,maxStates,maxSets,canonical=s=>s,impossible=()=>false}){
 const wanted=new Set(targets),seen=new Set(),memo=new Map(),budget=Symbol('budget');
 let expanded=0;
 const goal=(s,t)=>t>=earliestVisitAt&&stationary(s)&&wanted.has(s.stationId);
 function groups(states,t){
   const g=new Map();
   for(const raw of states){
     const s=canonical(raw,t),k=key(s),node=JSON.stringify([t,k]);
     if(!seen.has(node)){if(seen.size>=maxStates)throw budget;seen.add(node);}
     const o=goal(s,t)?'visited':JSON.stringify([s.mode,stationary(s)?s.stationId:null]);
     if(!g.has(o))g.set(o,new Map());g.get(o).set(k,s);
   }
   return [...g.values()].map(m=>[...m.entries()].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).map(x=>x[1]));
 }
 const options={actions,start,cap,waitSeconds};
 function win(states,t){
   const k=JSON.stringify([t,states]);if(memo.has(k))return memo.get(k);
   if(expanded>=maxSets)throw budget;expanded++;
   let result=false;
   if(states.every(s=>goal(s,t)))result=true;
   else if(t<deadline&&!states.some(s=>impossible(s,t))){
     const rows=states.map(s=>new Map(choices(s,t,options)));
     for(const id of [...rows[0].keys()].sort()){
       if(!rows.every(r=>r.has(id)))continue;
       const pending=rows.map(r=>r.get(id));
       let next=deadline;
       if(earliestVisitAt>t)next=Math.min(next,earliestVisitAt);
       for(const s of pending)next=Math.min(next,s.readyAt??s.arrivalAt);
       if(!Number.isSafeInteger(next)||next<=t)throw new Error('event visit clock');
       if(groups(pending.map(s=>advance(s,next)),next).every(g=>win(g,next))){result=true;break;}
     }
   }
   memo.set(k,result);return result;
 }
 try{return {kind:roots.length?(groups(roots,at).every(g=>win(g,at))?'feasible':'infeasible'):'empty',nodes:seen.size,expanded};}
 catch(e){if(e!==budget)throw e;return {kind:'budget-exhausted',nodes:seen.size,expanded};}
}
// Earliest individual station presence, using the real competition cap rather
// than shortening waits to a candidate deadline. Separate bounded work count.
export function earliestEventVisits({root,at,start,cap,deadline,earliestVisitAt,actions,waitSeconds,maxNodes}){
 const todo=[{s:root,t:at}],seen=new Set(),times=new Map();
 while(todo.length){
   const {s,t}=todo.pop(),k=JSON.stringify([t,s]);
   if(seen.has(k))continue;
   if(seen.size>=maxNodes)return {kind:'budget-exhausted',nodes:seen.size,times:new Map()};
   seen.add(k);
   if(stationary(s)){
     const v=Math.max(t,earliestVisitAt);
     if(v<=deadline&&(s.mode==='station'||v<=s.readyAt))times.set(s.stationId,Math.min(times.get(s.stationId)??Infinity,v));
   }
   if(t>=deadline)continue;
   for(const [,p] of choices(s,t,{actions,start,cap,waitSeconds})){
     const n=p.readyAt??p.arrivalAt;
     if(n<=deadline)todo.push({s:advance(p,n),t:n});
   }
 }
 return {kind:'complete',nodes:seen.size,times};
}
