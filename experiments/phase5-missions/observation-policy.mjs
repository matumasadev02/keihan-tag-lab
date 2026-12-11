// Abstract finite fixture; not a proof for the board or real participants.
// Each transition consumes one tick. Goals must be absorbing if they may
// coexist with non-goals in an information set. No probability assumption.
export function checkObservationPolicy({nodes,roots,horizon,maxSets=10000}){
 const id=x=>typeof x==='string'&&x.length>0;
 const tick=x=>Number.isSafeInteger(x)&&x>=0;
 if(!Array.isArray(nodes)||!Array.isArray(roots)||!tick(horizon)||horizon>30||!tick(maxSets)||!maxSets)throw new TypeError('fixture');
 const by=new Map();
 for(const n of nodes){
   if(!id(n?.id)||by.has(n.id)||!id(n.observation)||typeof n.goal!=='boolean'||!Array.isArray(n.actions))throw new TypeError('node');
   const actions=new Map();
   for(const a of n.actions){
     if(!id(a?.id)||actions.has(a.id)||!Array.isArray(a.next)||!a.next.length||a.next.some(x=>!id(x))||new Set(a.next).size!==a.next.length)throw new TypeError('action');
     actions.set(a.id,a.next);
   }
   by.set(n.id,{...n,actions});
 }
 for(const n of by.values())for(const next of n.actions.values())for(const x of next){
   if(!by.has(x)||n.goal&&!by.get(x).goal)throw new TypeError('successor or nonabsorbing goal');
 }
 if(new Set(roots).size!==roots.length||roots.some(x=>!by.has(x)))throw new TypeError('roots');
 if(!roots.length)return {kind:'empty',expanded:0};
 const groups=ids=>{
   const g=new Map();
   for(const x of new Set(ids)){const o=by.get(x).observation;const a=g.get(o)??[];a.push(x);g.set(o,a);}
   return [...g.values()].map(a=>a.sort());
 };
 const memo=new Map();let expanded=0;
 const budget=Symbol('budget');
 function win(ids,left){
   const key=JSON.stringify([left,ids]);
   if(memo.has(key))return memo.get(key);
   if(++expanded>maxSets)throw budget;
   const rows=ids.map(x=>by.get(x));
   let ok=rows.every(n=>n.goal);
   if(!ok&&left>0){
     for(const a of [...rows[0].actions.keys()].sort()){
       if(!rows.every(n=>n.actions.has(a)))continue;
       const next=rows.flatMap(n=>n.actions.get(a));
       if(groups(next).every(g=>win(g,left-1))){ok=true;break;}
     }
   }
   memo.set(key,ok);return ok;
 }
 try{return {kind:groups(roots).every(g=>win(g,horizon))?'feasible':'infeasible',expanded};}
 catch(e){if(e!==budget)throw e;return {kind:'budget-exhausted',expanded:Math.min(expanded,maxSets)};}
}
