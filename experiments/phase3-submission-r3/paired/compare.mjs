// Synthetic integration experiment, not production rules.
function solve(c,policy="optimal"){
 const {H,p,qLow,dHigh,dLow,quota,wait,fee,initial,cap,period,timing,guard,alt}=c;
 if(!["head","end"].includes(timing)||!["legacy","some","all"].includes(guard)||!["all","select","optimal"].includes(policy)||![H,quota,wait,fee,initial,cap,period].every(x=>Number.isSafeInteger(x)&&x>=0)||initial>cap||![dHigh,dLow].every(x=>Number.isSafeInteger(x)&&x>=1)||![p,qLow].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||!Number.isFinite(alt)||alt<0)throw Error("config");
 const memo=new Map(), zero=()=>Array(9).fill(0), add=(v,i,n=1)=>v.map((x,j)=>x+(i===j?n:0)), mix=(a,b,w)=>a.map((x,i)=>w*x+(1-w)*b[i]), val=v=>v[0]+v[1];
 // vector: mission, alternative, offers, infeasible offers, rejects, forced abandon, credits, fees, alternative spend.
 function credit(m,tick){return Number(period>0&&tick%period===0&&m<cap);}
 function dp(t,b,m,cd,phase,g=0,k=0){
  if(t===0)return zero();
  const key=[t,b,m,cd,phase,g,k].join(",");if(memo.has(key))return memo.get(key);
  const start=H-t+1,head=timing==="head"?credit(m,start):0; m+=head;
  const go=(n,b1,m1,c1,phase1,g1=0,k1=0)=>{
   let credits=0;
   for(let j=0;j<n;j++){
    // first head credit already applied; later ticks have no intervening decision.
    if(timing==="end"||j>0){const a=credit(m1,start+j);m1+=a;credits+=a;}
   }
   return add(dp(t-n,b1,m1,c1,phase1,g1,k1),6,credits);
  };
  const end=()=>go(1,b,m,wait,"idle");let actions=[];
  if(phase==="idle"){
   const minimum=guard==="legacy"?1:guard==="some"?Math.min(dHigh,dLow):Math.max(dHigh,dLow);
   if(t>=2+minimum&&b>0&&cd===0&&m>=fee){
    const branch=g=>add(go(1,b-1,m-fee,0,"offer",g),3,Number(t-2<(g?dHigh:dLow)));
    actions.push(["request",add(add(mix(branch(1),branch(0),p),2),7,fee)]);
   }
   if(m>0&&alt>0)actions.push(["alternative",add(add(go(1,b,m-1,Math.max(0,cd-1),"idle"),1,alt),8)]);
   actions.push(["wait",go(1,b,m,Math.max(0,cd-1),"idle")]);
  }else if(phase==="offer"){
   actions.push(["accept",go(1,b,m,0,"active",g,2)],["reject",add(end(),4)]);
  }else{
   const d=g?dHigh:dLow;
   if(t>=d){const next=go(d,b,m,wait,"idle"),fail=k===1?next:go(d,b,m,0,"active",g,k-1);actions.push(["continue",mix(add(next,0,g?2:1),fail,g?.75:qLow)]);}
   actions.push(["abandon",add(end(),5,Number(t<d))]);
  }
  let best=actions[0];if(policy==="optimal"){for(const a of actions.slice(1))if(val(a[1])>val(best[1])+1e-12)best=a;}
  else if(policy==="select"&&phase==="offer"&&!g)best=actions[1];
  const result=add(best[1],6,head);memo.set(key,result);return result;
 }
 const v=dp(H,quota,initial,0,"idle");return {utility:val(v),mission:v[0],alt:v[1],offers:v[2],infeasible:v[3],rejects:v[4],forced:v[5],credited:v[6],fee:v[7],spend:v[8]};
}

function checks(){const a={H:4,p:1,qLow:.15,dHigh:1,dLow:1,quota:4,wait:0,fee:0,initial:0,cap:4,period:0,timing:"end",guard:"legacy",alt:0};const out=[];const check=(n,v)=>{if(!v)throw Error(n);out.push(n);};check("baseline",Math.abs(solve(a,"all").mission-1.875)<1e-9);check("long-impossible",solve({...a,dHigh:3},"all").infeasible===1);check("all-guard",solve({...a,dHigh:3,guard:"all"},"all").offers===0);check("some-both-long",solve({...a,H:3,dHigh:2,dLow:2,guard:"some"},"all").offers===0);check("some-not-all",solve({...a,dHigh:3,guard:"some"},"all").infeasible===1);check("head-credit-first",solve({...a,H:1,period:1,timing:"head",alt:1}).alt===1);check("end-credit-last",solve({...a,H:1,period:1,timing:"end",alt:1}).alt===0);check("zero-alt",solve({...a,initial:2},"all").spend===0);check("no-quota",solve({...a,quota:0}).offers===0);check("no-funds",solve({...a,fee:1}).offers===0);check("quota",solve({...a,H:14,quota:2}).offers<=2+1e-9);check("cap",solve({...a,H:6,cap:0,period:2}).credited===0);check("multi-tick-credit",solve({...a,H:6,dHigh:3,period:2},"all").credited===3);for(const bad of [{timing:"typo"},{guard:"typo"},{H:-1},{cap:-1},{initial:5},{dHigh:0},{p:2}]){let rejected=false;try{solve({...a,...bad});}catch(e){rejected=e.message==="config";}check("invalid-"+Object.keys(bad)[0],rejected);}return out;}

function grid(){const rows=[];for(const H of [5,10])for(const p of [.25,.75])for(const [dHigh,dLow] of [[1,1],[2,2],[3,1],[1,3]])for(const mode of ["A0","A1","A2","A3","A4","A4C"])for(const period of [0,2])for(const timing of ["head","end"])for(const guard of ["legacy","some","all"]){const c={H,p,qLow:.15,dHigh,dLow,quota:["A2","A3"].includes(mode)?2:H,wait:["A1","A3","A4C"].includes(mode)?2:0,fee:["A4","A4C"].includes(mode)?1:0,initial:2,cap:4,period,timing,guard,alt:.75};const all=solve(c,"all"),select=solve(c,"select"),opt=solve(c);for(const x of [all,select,opt])if(x.fee+x.spend>c.initial+x.credited+1e-9||x.offers>c.quota+1e-9||x.infeasible>x.offers+1e-9||guard==="all"&&x.infeasible>1e-9)throw Error("invariant");if(opt.utility+1e-9<Math.max(all.utility,select.utility))throw Error("dominance");rows.push({mode,...c,all,select,opt});}return rows;}

function summary(rows){return ["legacy","some","all"].map(guard=>{const a=rows.filter(x=>x.guard===guard),avg=f=>a.reduce((s,x)=>s+f(x),0)/a.length;return {guard,n:a.length,utility:avg(x=>x.opt.utility),infeasible:avg(x=>x.opt.infeasible),fixedInfeasible:avg(x=>x.all.infeasible),offers:avg(x=>x.opt.offers)};});}

function paired(rows){
 const key=(x,omit)=>JSON.stringify(Object.fromEntries(Object.entries(x).filter(([k])=>!["all","select","opt",...omit].includes(k))));
 function compare(axis,left,right,filter=()=>true){
  const a=rows.filter(x=>filter(x)&&x[axis]===left), b=new Map(rows.filter(x=>filter(x)&&x[axis]===right).map(x=>[key(x,[axis]),x]));
  const pairs=a.map(x=>{const y=b.get(key(x,[axis]));if(!y)throw Error("missing pair");return {delta:y.opt.utility-x.opt.utility,mission:y.opt.mission-x.opt.mission,infeasible:y.opt.infeasible-x.opt.infeasible};});
  if(pairs.length!==b.size)throw Error("pair count");
  const mean=k=>pairs.reduce((s,x)=>s+x[k],0)/pairs.length;
  return {axis,left,right,n:pairs.length,better:pairs.filter(x=>x.delta>1e-9).length,worse:pairs.filter(x=>x.delta< -1e-9).length,tied:pairs.filter(x=>Math.abs(x.delta)<=1e-9).length,mean:mean("delta"),mission:mean("mission"),infeasible:mean("infeasible"),min:Math.min(...pairs.map(x=>x.delta)),max:Math.max(...pairs.map(x=>x.delta))};
 }
 return [compare("guard","legacy","some"),compare("guard","legacy","all"),compare("timing","end","head",x=>x.period>0),compare("timing","end","head",x=>x.period===0),...["A0","A1","A2","A3","A4","A4C"].map(m=>({...compare("guard","legacy","all",x=>x.mode===m),mode:m}))];
}
const rows=grid();console.log(JSON.stringify(paired(rows),null,2));
