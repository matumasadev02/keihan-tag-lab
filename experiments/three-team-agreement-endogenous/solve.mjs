import {teams,limits,key,roots,actions,kernel,edges,sum} from "../three-team-agreement-reachability/solve.mjs";
import {terminal} from "../three-team-continuation/solve.mjs";
import {choose} from "../three-team-agreement-strategy/solve.mjs";
import {consent} from "./consent.mjs";
import {hunterJoint,jointConsent} from "./diagnostics.mjs";
import {analyzeLocal} from "../three-team-agreement-vulnerabilities/local.mjs";
import {cases as structures} from "./reach.mjs";
import {strictHunterAction} from "../three-team-short-cycle/solve.mjs";
const den=16384,tol=1e-10,zeros=()=>[0,0,0];
const close=(a,b)=>{if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>1e-9)throw Error("invariant "+a+" vs "+b);};
export function cases(B=13){return structures(B).flatMap(c=>["agree-first","disagree-first"].flatMap(consentSelection=>["pursue","wait"].map(selection=>({...c,consentSelection,selection}))));}
export function evaluate(c,{budget=limits,clock=()=>Date.now(),rss=()=>null,diagnose=false,king=false}={}){
 if(!cases(c.B).some(x=>Object.keys(x).every(k=>x[k]===c[k])))throw Error("unregistered config");
 for(const k of Object.keys(limits))if(!Number.isFinite(budget[k])||budget[k]<=0||budget[k]>limits[k])throw Error("invalid budget");
 if(typeof king!=="boolean")throw Error("king");
 const kd={pursuitStates:0,localImpossible:0,kingStates:0,selectedKingStates:0,expectedKingVisits:0,witness:null};
 if(typeof diagnose!=="boolean")throw Error("diagnose");
 const d={pursuitWeak:0,pursuitStrict:0,consentWeak:0,consentStrict:0,selectedPursuitWeak:0,selectedPursuitStrict:0,everPursuitStrict:0,everConsentStrict:0,expectedPursuitStrict:0,expectedConsentStrict:0,pursuitWitness:null,consentWitness:null};
 const start=clock(),memo=new Map(),seen=new Set(),terminals=new Map(),initial=roots(c);
 const m={consentStates:0,pursuitStates:0,terminalStates:0,expandedConsent:0,expandedPursuit:0,consentEdges:0,pursuitEdges:0,workEdges:0,mixedPursuit:0,weakMutualStates:0,strictMutualStates:0,establishedStates:0,nearBoundaryStates:0,maxRegret:0,maxSubgameRegret:0,maxRssMiB:null};
 let stage="backward";
 const count=()=>m.consentStates+m.pursuitStates+m.terminalStates,report=()=>({...m,keys:count(),edges:m.consentEdges+m.pursuitEdges,elapsedMs:Math.max(0,clock()-start)});
 const stop=(reason,witness)=>{const e=Error(reason);e.unresolved=true;e.witness=witness;throw e;};
 const guard=()=>{const v=rss();if(v!==null){if(!Number.isFinite(v)||v<0)throw Error("RSS");m.maxRssMiB=Math.max(m.maxRssMiB??0,v);if(v>=budget.rssMiB)stop("rss");}if(clock()-start>=budget.ms)stop("time");};
 const reserve=()=>{if(count()>=budget.states)stop("states");};
 const work=type=>{if(m.workEdges>=budget.edges)stop("edges");m.workEdges++;if(stage==="backward")m[type]++;};
 const terminalU=s=>{const k=JSON.stringify([s.t,s.n,s.R,s.H,s.P]);if(!terminals.has(k)){if(stage!=="backward")throw Error("missing terminal");reserve();terminals.set(k,terminal(s.n,s.R,s.H,c.objective).map(x=>Number(x)/12));m.terminalStates++;}return terminals.get(k);};
 const cached=Object.fromEntries([1,2].map(cap=>[cap,teams.map(i=>actions(i,cap).map(a=>({a,events:kernel(i,a,c.mode,cap)})))]));
 const transition=(s,b,k)=>{const {a,events}=cached[s.cap][s.i][k],out=edges({...c,share:b?c.share:0},s,a,events);for(const o of out)work("pursuitEdges");return out;};
 function solve(s){
  const k=key(s),old=memo.get(k);if(old)return old;
  guard();if(seen.has(k))throw Error("cyclic state");seen.add(k);reserve();m.consentStates++;
  for(let j=0;j<4;j++)work("consentEdges");
  const a=cached[s.cap][s.i].map(x=>x.a),branches=[];
  for(const b of [0,1]){
   guard();reserve();m.pursuitStates++;
   const win=[];
   const payoffs=a.map((_,k)=>{const u=zeros(),w=zeros();for(const o of transition(s,b,k)){const child=o.state?solve(o.state):null,v=child?child.u:terminalU(o.terminal);for(const j of teams)u[j]+=o.w/den*v[j];if(king){const cw=child?child.win:terminal(o.terminal.n,o.terminal.R,o.terminal.H,"roleWin").map(x=>Number(x)/12);for(const j of teams)w[j]+=o.w/den*cw[j];}}close(sum(u),1.5);if(king){close(sum(w),1);win.push(w.map(x=>Math.min(1,Math.max(0,x))));}return u;});
   let z;try{z=choose(payoffs,a,s.i,c.selection);}catch(e){if(String(e).includes("no verified mixed candidate"))stop("mixed-search",{state:s,branch:b,payoffs});throw e;}
   guard();if(z.checked.maxRegret>tol)stop("local-regret",{state:s,branch:b});
   m.maxRegret=Math.max(m.maxRegret,z.checked.maxRegret);m.mixedPursuit+=Number(!z.pureCount);m.expandedPursuit++;
   const weights=a.map(x=>x.reduce((w,y,j)=>w*z.p[j][y],1));close(sum(weights),1);
   const branch={u:z.checked.utility,p:z.p,weights,actionValues:z.checked.actionValues,mixed:!z.pureCount};if(diagnose){branch.joint=hunterJoint(a,payoffs,z.p,s.i,branch.u);d.pursuitWeak+=Number(branch.joint.weak);d.pursuitStrict+=Number(branch.joint.strict);if(branch.joint.strict&&!d.pursuitWitness)d.pursuitWitness={state:s,branch:b,witness:branch.joint.witness};}if(king){const r=analyzeLocal({actions:a,policy:z.p,payoffs,win,rank:payoffs.map(u=>u.map(x=>Math.min(1,Math.max(0,x)))),runner:s.i});branch.win=r.baseWin;branch.king=r.king.length>0;kd.pursuitStates++;kd.localImpossible+=Number(r.localImpossible.length>0);kd.kingStates+=Number(branch.king);if(branch.king&&!kd.witness)kd.witness={state:s,branch:b,witness:r.king[0]};}branches.push(branch);
  }
  const q=consent(branches[0].u,branches[1].u,s.i,c.consentSelection);
  if(q.maxRegret>tol)stop("consent-regret",{state:s});
  m.maxRegret=Math.max(m.maxRegret,q.maxRegret);m.weakMutualStates+=Number(q.weakMutual);m.strictMutualStates+=Number(q.strictMutual);m.establishedStates+=Number(q.established);m.nearBoundaryStates+=Number(q.nearBoundary);m.expandedConsent++;
  const v={s,branches,q,u:q.utility};if(diagnose){v.joint=jointConsent(q,branches);d.consentWeak+=Number(v.joint.weak);d.consentStrict+=Number(v.joint.strict);d.selectedPursuitWeak+=Number(branches[Number(q.established)].joint.weak);d.selectedPursuitStrict+=Number(branches[Number(q.established)].joint.strict);if(v.joint.strict&&!d.consentWitness)d.consentWitness={state:s,established:q.established,delta:v.joint.delta};}if(king){const z=branches[Number(q.established)];v.win=z.win;kd.selectedKingStates+=Number(z.king);}memo.set(k,v);return v;
 }
 try{
  const utility=zeros();for(const s of initial){const v=solve(s);for(const j of teams)utility[j]+=v.u[j]/3;}
  stage="best-response";
  for(const v of memo.values()){
   guard();const s=v.s,a=cached[s.cap][s.i].map(x=>x.a);
   for(const b of [0,1]){
    const z=v.branches[b],values=teams.map(j=>Array(j===s.i||s.cap===1?2:3).fill(0));
    for(let k=0;k<a.length;k++){const w=teams.map(j=>teams.reduce((p,h)=>j===h?p:p*z.p[h][a[k][h]],1));if(!w.some(x=>x>0))continue;
     for(const o of transition(s,b,k)){const u=o.state?memo.get(key(o.state)).br:terminalU(o.terminal);if(!u)throw Error("BR order");for(const j of teams)values[j][a[k][j]]+=w[j]*o.w/den*u[j];}
    }
    z.br=values.map(x=>Math.max(...x));for(const j of teams)m.maxSubgameRegret=Math.max(m.maxSubgameRegret,z.br[j]-z.u[j]);
   }
   for(let k=0;k<4;k++)work("consentEdges");
   const b=Number(v.q.established);
   v.br=teams.map(j=>j===s.i?v.branches[b].br[j]:Math.max(v.branches[b].br[j],v.branches[Number(v.q.chosen[1-v.q.hunters.indexOf(j)]===1&&!v.q.chosen[v.q.hunters.indexOf(j)])].br[j]));
   for(const j of teams)m.maxSubgameRegret=Math.max(m.maxSubgameRegret,v.br[j]-v.u[j]);
   if(m.maxSubgameRegret>1e-8)stop("global-regret",{state:s});
  }
  stage="forward";
  const buckets=Array.from({length:c.B},()=>new Map());
  const add=(s,p,without,noPursuit=0,noConsent=0)=>{const k=key(s),v=buckets[s.t].get(k);if(v){v.p+=p;v.without+=without;v.noPursuit+=noPursuit;v.noConsent+=noConsent;}else buckets[s.t].set(k,{s,p,without,noPursuit,noConsent});};
  for(const s of initial)add(s,1/3,1/3,1/3,1/3);
  const f={mass:0,innings:0,active:0,unused:0,agreedInnings:0,everAgreed:0,weakMutualInnings:0,strictMutualInnings:0,missionAttempts:0,missionSuccess:0,captures:0,waitInnings:0,strictWaitInnings:0,strictDelayInnings:0,waitingPartnerPoints:0,utility:zeros(),R:zeros(),H:zeros()};
  for(let t=c.B-1;t>=2;t--)for(const {s,p,without,noPursuit,noConsent} of buckets[t].values()){
   guard();const v=memo.get(key(s)),b=Number(v.q.established),z=v.branches[b],h=v.q.hunters;
   if(diagnose){d.expectedPursuitStrict+=p*Number(z.joint.strict);d.expectedConsentStrict+=p*Number(v.joint.strict);}
   if(king)kd.expectedKingVisits+=p*Number(z.king);
   work("consentEdges");f.innings+=p;f.agreedInnings+=p*b;f.weakMutualInnings+=p*Number(v.q.weakMutual);f.strictMutualInnings+=p*Number(v.q.strictMutual);
   for(let k=0;k<z.weights.length;k++){const w=z.weights[k];if(!w)continue;const a=cached[s.cap][s.i][k].a, mass=p*w;
    f.missionAttempts+=mass*a[s.i];f.waitInnings+=mass*Number(h.some(j=>a[j]===0));
    f.strictWaitInnings+=mass*Number(h.some(j=>a[j]===0&&strictHunterAction(s.cap,0,z.actionValues[j],tol)));
    f.strictDelayInnings+=mass*Number(s.cap===2&&h.some(j=>a[j]===1&&strictHunterAction(s.cap,1,z.actionValues[j],tol)));
    for(const o of transition(s,b,k)){const q=mass*o.w/den,none=b?0:without*w*o.w/den;f.active+=q*o.L;f.captures+=q*Number(o.c!==null);f.missionSuccess+=q*Number(o.c===null&&a[s.i]===1);
     if(o.c!==null){const j=h.find(j=>j!==o.c);if(a[j]===0)f.waitingPartnerPoints+=q*o.gain[j]/20;}
     const np=diagnose&&!z.joint.strict?noPursuit*w*o.w/den:0,nc=diagnose&&!v.joint.strict?noConsent*w*o.w/den:0;
     if(o.state){add(o.state,q,none,np,nc);continue;}
     if(diagnose){d.everPursuitStrict+=q-np;d.everConsentStrict+=q-nc;}
     const y=o.terminal,u=terminalU(y);f.mass+=q;f.everAgreed+=q-none;f.unused+=q*y.t;for(const j of teams){f.utility[j]+=q*u[j];f.R[j]+=q*y.R[j]/20;f.H[j]+=q*y.H[j]/20;}
    }
   }
  }
  close(f.mass,1);close(f.active+f.innings+f.unused+1,c.B);close(sum(utility),1.5);for(const j of teams)close(f.utility[j],utility[j]);if(f.everAgreed<-tol||f.everAgreed>1+tol||f.agreedInnings>f.innings+tol||f.strictMutualInnings>f.weakMutualInnings+tol)throw Error("forward consent");
  if(diagnose)for(const k of ["everPursuitStrict","everConsentStrict"])if(d[k]<-tol||d[k]>1+tol)throw Error("diagnostic probability");guard();return {...c,status:"verified",...report(),utility,forward:f,...(diagnose?{diagnostics:d}:{}),...(king?{kingDiagnostics:kd}:{})};
 }catch(e){if(!e.unresolved)throw e;return {...c,status:"unresolved",reason:e.message,stage,countsAreLowerBounds:true,...report(),...(e.witness?{witness:e.witness}:{})};}
}
export function deterministic({elapsedMs,maxRssMiB,...x}){return x;}
