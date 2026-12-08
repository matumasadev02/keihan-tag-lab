import {teams,limits,key,roots,actions,kernel,edges,sum} from "../three-team-agreement-reachability/solve.mjs";
// Every inning has one pre-consent state and two distinct pursuit branches.
// No accepted consent persists across innings; three rejection profiles share the same branch.
export function cases(B=13){if(![13,16,19].includes(B))throw Error("budget");return ["M0","M1","M2"].flatMap(model=>[2,3].map(share=>({B,model,share,bonus:1,mode:"asymmetric",simultaneous:"attributed",objective:"roleRank"})));}
export function enumerate(c,{budget=limits,clock=()=>Date.now(),rss=()=>null}={}){
 if(!cases(c.B).some(x=>Object.keys(x).every(k=>x[k]===c[k])))throw Error("unregistered config");
 for(const k of Object.keys(limits))if(!Number.isFinite(budget[k])||budget[k]<=0||budget[k]>limits[k])throw Error("invalid budget");
 const start=clock(),seen=new Set(),queue=[],terminals=new Set(),m={consentStates:0,pursuitStates:0,terminalStates:0,expandedConsent:0,expandedPursuit:0,consentEdges:0,pursuitEdges:0,maxRssMiB:null};
 const count=()=>m.consentStates+m.pursuitStates+m.terminalStates,report=()=>({...m,keys:count(),edges:m.consentEdges+m.pursuitEdges,elapsedMs:Math.max(0,clock()-start)});
 const stop=reason=>{const e=Error(reason);e.limit=true;throw e;};
 const guard=()=>{const v=rss();if(v!==null){if(!Number.isFinite(v)||v<0)throw Error("RSS");m.maxRssMiB=Math.max(m.maxRssMiB??0,v);if(v>=budget.rssMiB)stop("rss");}if(clock()-start>=budget.ms)stop("time");};
 const reserve=()=>{if(count()>=budget.states)stop("states");};
 const edge=type=>{if(m.consentEdges+m.pursuitEdges>=budget.edges)stop("edges");m[type]++;};
 function add(s,branch=null){const k=JSON.stringify([key(s),branch]);if(seen.has(k))return;reserve();seen.add(k);queue.push({s,branch});m[branch===null?"consentStates":"pursuitStates"]++;}
 const cached=Object.fromEntries([1,2].map(cap=>[cap,teams.map(i=>actions(i,cap).map(a=>({a,events:kernel(i,a,c.mode,cap)})))]));
 try{guard();for(const s of roots(c))add(s);
 for(let i=0;i<queue.length;i++){guard();const {s,branch}=queue[i];
 if(branch===null){for(const b of [0,0,0,1]){edge("consentEdges");add(s,b);}m.expandedConsent++;continue;}
 for(const {a,events} of cached[s.cap][s.i])for(const o of edges({...c,share:branch?c.share:0},s,a,events)){edge("pursuitEdges");if(o.state)add(o.state);else{const y=o.terminal,k=JSON.stringify([y.t,y.n,y.R,y.H,y.P]);if(!terminals.has(k)){reserve();terminals.add(k);m.terminalStates++;}}}
 m.expandedPursuit++;
 }guard();return {...c,status:"complete",...report()};
 }catch(e){if(!e.limit)throw e;return {...c,status:"unresolved",reason:e.message,countsAreLowerBounds:true,...report()};}
}
export function deterministic({elapsedMs,maxRssMiB,...x}){return x;}
