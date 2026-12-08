// Research-only fixed complete role schedules; independent team decisions.
function solve(schedule,c,policy="optimal"){
 const {mode,cap,runnerValue,hunterValue,correction,cause}=c;
 const memo=new Map(),zero=()=>Array(7).fill(0),add=(a,b)=>a.map((x,i)=>x+b[i]),value=a=>a[0]+a[1];
 // runner benefit, hunter benefit, granted, discarded, spent, mission attempts, applied count reduction
 function dp(i,m,seenRunner){
  if(i===schedule.length)return zero();
  const key=[i,m,seenRunner].join(",");if(memo.has(key))return memo.get(key);
  const runner=schedule[i]==="R";
  const reduction=Number(runner&&seenRunner&&correction==="responsibility"&&cause==="player");
  const before=mode==="reset"?0:m, balance=Math.min(cap,before+1), discarded=m+1-balance;
  const max=Math.min(balance,runner?2-reduction:2);
  let best=null;
  for(let n=0;n<=max;n++){
   const base=runner?runnerValue:hunterValue;
   const gain=n===0?0:base+(n===2?base*.5:0);
   const v=add(dp(i+1,balance-n,seenRunner||runner),[runner?gain:0,runner?0:gain,1,discarded,n,runner?n:0,reduction]);
   if(best===null||policy==="greedy"&&n===max||policy==="optimal"&&value(v)>value(best)+1e-12)best=v;
  }
  memo.set(key,best);return best;
 }
 const v=dp(0,0,false),nr=schedule.filter(x=>x==="R").length,nh=schedule.length-nr;
 if(v[4]+v[3]>v[2]+1e-9)throw Error("conservation");
 return {runner:v[0],hunter:v[1],utility:value(v),granted:v[2],discarded:v[3],spent:v[4],ending:v[2]-v[3]-v[4],attempts:v[5],reductions:v[6],runnerAvg:v[0]/nr,hunterAvg:v[1]/nh,roleAvg:(v[0]/nr+v[1]/nh)/2};
}

function evaluate(c,policy="optimal"){
 const schedule=Array.from({length:c.teams*c.cycles},(_,i)=>i%c.teams);
 const teams=Array.from({length:c.teams},(_,j)=>solve(schedule.map(x=>x===j?"R":"H"),c,policy));
 const gap=k=>Math.max(...teams.map(x=>x[k]))-Math.min(...teams.map(x=>x[k]));
 return {teams,roleGap:gap("roleAvg"),runnerGap:gap("runnerAvg"),hunterGap:gap("hunterAvg"),meanAttempts:teams.reduce((s,x)=>s+x.attempts,0)/teams.length,meanUtility:teams.reduce((s,x)=>s+x.utility,0)/teams.length};
}

function checks(){const base={teams:2,cycles:2,mode:"reset",cap:2,runnerValue:2,hunterValue:1,correction:"waive",cause:"player"};const out=[];const check=(n,v)=>{if(!v)throw Error(n);out.push(n);};check("reset-equal",evaluate(base).roleGap===0);check("three-reset-equal",evaluate({...base,teams:3}).roleGap===0);check("grant-count",evaluate(base).teams.every(x=>x.granted===4));check("carry-order-counterexample",evaluate({...base,cycles:1,mode:"carry",hunterValue:0}).runnerGap>0);check("cap-one-equals-reset",Math.abs(evaluate({...base,mode:"carry",cap:1}).meanUtility-evaluate({...base,cap:1}).meanUtility)<1e-9);check("no-first-runner-debit",evaluate({...base,cycles:1,correction:"responsibility"}).teams.every(x=>x.reductions===0));check("player-count-debit",evaluate({...base,correction:"responsibility"}).teams.every(x=>x.reductions===1));check("unknown-no-debit",evaluate({...base,correction:"responsibility",cause:"unknown"}).teams.every(x=>x.reductions===0));check("system-no-debit",evaluate({...base,correction:"responsibility",cause:"system"}).teams.every(x=>x.reductions===0));check("carry-dominates-greedy",evaluate({...base,mode:"carry"}).meanUtility+1e-9>=evaluate({...base,mode:"carry"},"greedy").meanUtility);return out;}

function grid(){const rows=[];for(const teams of [2,3])for(const cycles of [1,2,3])for(const mode of ["reset","carry"])for(const cap of [1,2,4])for(const runnerValue of [1,2])for(const hunterValue of [0,.5,1.5])for(const correction of ["waive","responsibility"])for(const cause of ["player","system","unknown"]){const c={teams,cycles,mode,cap,runnerValue,hunterValue,correction,cause};const opt=evaluate(c),greedy=evaluate(c,"greedy");if(opt.meanUtility+1e-9<greedy.meanUtility)throw Error("dominance");for(let i=0;i<teams;i++)if(opt.teams[i].utility+1e-9<greedy.teams[i].utility)throw Error("team dominance");rows.push({...c,opt,greedy});}return rows;}

function summary(rows){return [2,3].flatMap(teams=>["reset","carry"].map(mode=>{const a=rows.filter(x=>x.teams===teams&&x.mode===mode);const avg=f=>a.reduce((s,x)=>s+f(x),0)/a.length;return {teams,mode,n:a.length,orderGapCases:a.filter(x=>x.opt.roleGap>1e-9).length,meanRoleGap:avg(x=>x.opt.roleGap),maxRoleGap:Math.max(...a.map(x=>x.opt.roleGap)),meanAttempts:avg(x=>x.opt.meanAttempts),meanUtility:avg(x=>x.opt.meanUtility)};}));}
const cases=checks(),rows=grid(); console.log(JSON.stringify({cases,summary:summary(rows),rows},null,2));
