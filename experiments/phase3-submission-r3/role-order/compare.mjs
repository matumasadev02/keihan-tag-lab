// Complete schedules known in advance; role benefit intervals among total-utility optima.
function permutations(n){const out=[];function rec(a){if(a.length===n){out.push(a);return;}for(let i=0;i<n;i++)if(!a.includes(i))rec([...a,i]);}rec([]);return out;}

function evaluate(c){
 const {teams,cycles,mode,cap,runnerValue,hunterValue,order}=c;
 if(![2,3].includes(teams)||![1,2,3].includes(cycles)||!["reset","carry"].includes(mode)||!Number.isSafeInteger(cap)||cap<1||![runnerValue,hunterValue].every(x=>Number.isFinite(x)&&x>=0)||!["repeat","rotate","redraw"].includes(order))throw Error("config");
 const perms=permutations(teams),schedules=[];
 function build(a){if(a.length===cycles){schedules.push(a.flat());return;}const choices=!a.length||order==="redraw"?perms:order==="repeat"?[a[0]]:[[...a.at(-1).slice(1),a.at(-1)[0]]];for(const p of choices)build([...a,p]);}build([]);
 function team(schedule,j){
  const nr=cycles,nh=cycles*(teams-1),memo=new Map();
  function dp(i,m){if(i===schedule.length)return {u:0,lo:0,hi:0};const key=i+","+m;if(memo.has(key))return memo.get(key);
   const runner=schedule[i]===j,b=Math.min(cap,(mode==="reset"?0:m)+1),v=runner?runnerValue:hunterValue;let best={u:-Infinity,lo:Infinity,hi:-Infinity};
   for(let k=0;k<=Math.min(2,b);k++){const gain=k===0?0:v*(k===1?1:1.5),next=dp(i+1,b-k),u=gain+next.u,part=gain/(2*(runner?nr:nh));
    if(u>best.u+1e-9)best={u,lo:part+next.lo,hi:part+next.hi};else if(Math.abs(u-best.u)<=1e-9){best.lo=Math.min(best.lo,part+next.lo);best.hi=Math.max(best.hi,part+next.hi);}
   }memo.set(key,best);return best;
  }return dp(0,0);
 }
 const result=schedules.map(s=>{const a=Array.from({length:teams},(_,j)=>team(s,j));return {a,minGap:Math.max(0,Math.max(...a.map(x=>x.lo))-Math.min(...a.map(x=>x.hi))),maxGap:Math.max(...a.flatMap((x,i)=>a.filter((_,j)=>j!==i).map(y=>x.hi-y.lo)))};});
 const means=Array.from({length:teams},(_,j)=>result.reduce((s,x)=>s+x.a[j].u,0)/result.length);
 return {schedules:result.length,expectedUtilityGap:Math.max(...means)-Math.min(...means),meanLowerGap:result.reduce((s,x)=>s+x.minGap,0)/result.length,meanUpperGap:result.reduce((s,x)=>s+x.maxGap,0)/result.length,nonzeroLower:result.filter(x=>x.minGap>1e-9).length/result.length};
}

function checks(){const c={teams:3,cycles:2,mode:"carry",cap:2,runnerValue:2,hunterValue:0,order:"redraw"};const out=[];const chk=(n,v)=>{if(!v)throw Error(n);out.push(n);};chk("permutations",permutations(3).length===6);chk("redraw",evaluate(c).schedules===36);chk("repeat",evaluate({...c,order:"repeat"}).schedules===6);chk("rotate",evaluate({...c,order:"rotate"}).schedules===6);chk("ex-ante-symmetry",evaluate(c).expectedUtilityGap<1e-9);chk("reset-zero-gap",evaluate({...c,mode:"reset"}).meanUpperGap<1e-9);chk("one-cycle-counterexample",evaluate({...c,cycles:1}).meanLowerGap>0);chk("cap-one",evaluate({...c,cap:1}).meanUpperGap<1e-9);chk("invalid-cap",(()=>{try{evaluate({...c,cap:0});return false;}catch(e){return e.message==="config";}})());return out;}

function grid(){const rows=[];for(const teams of [2,3])for(const cycles of [1,2,3])for(const mode of ["reset","carry"])for(const cap of [1,2,4])for(const runnerValue of [1,2])for(const hunterValue of [0,.5,1.5])for(const order of ["repeat","rotate","redraw"]){const c={teams,cycles,mode,cap,runnerValue,hunterValue,order},x=evaluate(c);if(x.expectedUtilityGap>1e-9||x.meanLowerGap>x.meanUpperGap+1e-9)throw Error("invariant");rows.push({...c,...x});}return rows;}

function summary(rows){return [2,3].flatMap(teams=>["repeat","rotate","redraw"].map(order=>{const a=rows.filter(x=>x.teams===teams&&x.mode==="carry"&&x.order===order);return {teams,order,n:a.length,lower:a.reduce((s,x)=>s+x.meanLowerGap,0)/a.length,upper:a.reduce((s,x)=>s+x.meanUpperGap,0)/a.length};}));}
const cases=checks(),rows=grid();console.log(JSON.stringify({cases,summary:summary(rows),rows},null,2));
