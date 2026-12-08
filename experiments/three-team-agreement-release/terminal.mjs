import {teams,actions,kernel,split,sum} from "../three-team-agreement-reachability/solve.mjs";
import {terminal} from "../three-team-continuation/solve.mjs";
import {choose} from "../three-team-agreement-strategy/solve.mjs";
// Terminal-only, already-agreed, simultaneous keep/release decision, then publicly observed pursuit.
// F3 both-release rule is an explicit hypothetical sensitivity, not an adopted rule.
const tol=1e-10;
export function cases(){
 const states=[{id:"runner-ahead",n:[1,1,0],R:[40,40,0],H:[0,0,60],i:2,cap:2},{id:"hunter-ahead",n:[1,1,0],R:[60,20,0],H:[60,0,0],i:2,cap:2},{id:"close",n:[1,1,0],R:[40,40,0],H:[18,18,24],i:2,cap:2}];
 return states.flatMap(state=>["roleRank","roleWin"].flatMap(objective=>["pursue","wait"].map(selection=>({state,objective,selection}))));
}
export function allocation(Q,i,c,hit,variant,released){
 if(!["Eprime","F1","F2","F3","expiry"].includes(variant)||!Array.isArray(released)||new Set(released).size!==released.length||released.some(j=>j===i||!teams.includes(j)))throw Error("release input");
 const base=split(Q,3,i,c,hit,"attributed");
 if(c===null)return {gain:base,consumed:0};
 if(variant==="Eprime"||variant!=="expiry"&&!released.length)return {gain:base,consumed:0};
 const gain=[0,0,0];gain[c]=variant==="expiry"?Q:variant==="F1"?Q*7/10:variant==="F2"||released.includes(c)?Q/2:Q*7/10;
 const consumed=Q-sum(gain);if(!gain.every(Number.isSafeInteger)||!Number.isSafeInteger(consumed)||consumed<0)throw Error("conservation");
 return {gain,consumed};
}
export function evaluate({state:s,objective,selection}){
 const h=teams.filter(j=>j!==s.i),a=actions(s.i,s.cap),Q=30*s.cap,n=s.n.map((x,j)=>x+Number(j===s.i)),constant=objective.endsWith("Rank")?1.5:1;
 if(n.some(x=>x!==1)||!["roleRank","roleWin"].includes(objective)||!["pursue","wait"].includes(selection))throw Error("terminal state");
 function branch(variant,released){
 const payoffs=[],losses=[];
 for(const act of a){const u=[0,0,0];let loss=0;for(const o of kernel(s.i,act,"asymmetric",s.cap)){
  const {gain,consumed}=allocation(Q,s.i,o.c,o.hit,variant,released),R=s.R.map((x,j)=>x+(j===s.i?20*o.L+(o.c===null&&act[j]===1?10*s.cap:0):0)),H=s.H.map((x,j)=>x+gain[j]),v=terminal(n,R,H,objective).map(x=>Number(x)/12);
  for(const j of teams)u[j]+=o.w/8192*v[j];loss+=o.w/8192*consumed;
 }if(Math.abs(sum(u)-constant)>1e-9)throw Error("utility");payoffs.push(u);losses.push(loss);}
 try{const z=choose(payoffs,a,s.i,selection);if(z.checked.maxRegret>tol)throw Error("regret");const w=a.map(x=>x.reduce((p,y,j)=>p*z.p[j][y],1));return {status:"verified",u:z.checked.utility,p:z.p,maxRegret:z.checked.maxRegret,consumed:sum(w.map((v,j)=>v*losses[j]))};}catch(e){if(String(e).includes("no verified mixed candidate"))return {status:"unresolved",reason:"mixed-search"};throw e;}
 }
 const baseline=branch("Eprime",[]),expiry=branch("expiry",[]),profiles=[[0,0],[1,0],[0,1],[1,1]],games=[];
 for(const variant of ["F1","F2","F3"]){
 const branches=profiles.map(p=>branch(variant,h.filter((_,j)=>p[j])));
 if(branches.some(x=>x.status!=="verified")){games.push({variant,status:"unresolved",branches});continue;}
 const equilibria=profiles.map((p,k)=>({p,k,regrets:h.map((j,l)=>Math.max(0,branches[k^(1<<l)].u[j]-branches[k].u[j]))})).filter(x=>x.regrets.every(v=>v<=tol));
 games.push({variant,status:equilibria.length?"pure-verified":"no-pure-unresolved",branches,equilibria,unilateralDelta:[branches[1].u[h[0]]-branches[0].u[h[0]],branches[2].u[h[1]]-branches[0].u[h[1]]],jointDelta:branches[3].u.map((x,j)=>x-branches[0].u[j])});
 }
 return {state:s,objective,selection,baseline,expiry,games};
}
