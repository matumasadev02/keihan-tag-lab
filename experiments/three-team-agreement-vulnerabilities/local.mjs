// R4b-1: one-stage deviations with the continuation policy held fixed.
const teams=[0,1,2],sum=a=>a.reduce((s,x)=>s+x,0);
const finiteVector=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
export function analyzeLocal({actions,policy,payoffs,win,rank,runner,epsilon=1e-10}){
 if(!teams.includes(runner)||!Number.isFinite(epsilon)||epsilon<=0||!Array.isArray(policy)||policy.length!==3||!Array.isArray(actions)||!actions.length)throw Error("invalid input");
 const sizes=policy.map(p=>{if(!Array.isArray(p)||!p.length||!p.every(x=>Number.isFinite(x)&&x>=0&&x<=1)||Math.abs(sum(p)-1)>epsilon)throw Error("policy");return p.length;});
 if(actions.length!==sizes.reduce((p,x)=>p*x,1)||new Set(actions.map(a=>JSON.stringify(a))).size!==actions.length||actions.some(a=>!finiteVector(a,3)||a.some((x,j)=>!Number.isSafeInteger(x)||x<0||x>=sizes[j])))throw Error("non-cartesian actions");
 for(const table of [payoffs,win,rank])if(!Array.isArray(table)||table.length!==actions.length||table.some(a=>!finiteVector(a,3)))throw Error("payoffs");
 if(win.some(u=>u.some(x=>x<0||x>1)||Math.abs(sum(u)-1)>epsilon)||rank.some(u=>u.some(x=>x<0||x>1)||Math.abs(sum(u)-1.5)>epsilon))throw Error("utility scale");
 const expectation=(table,fixed={})=>{const u=[0,0,0];let mass=0;actions.forEach((a,k)=>{let w=1;for(const j of teams){if(Object.hasOwn(fixed,j)){if(a[j]!==fixed[j])return;}else w*=policy[j][a[j]];}mass+=w;for(const i of teams)u[i]+=w*table[k][i];});if(Math.abs(mass-1)>epsilon)throw Error("mass");return u;};
 const utility=expectation(payoffs),baseWin=expectation(win),baseRank=expectation(rank),delta=(a,b)=>a.map((x,j)=>x-b[j]);
 const pair=[],king=[],localImpossible=[],uncertainImpossible=[];
 for(const i of teams){const m=Math.max(...win.map(u=>u[i]));if(m===0)localImpossible.push(i);else if(m<=epsilon)uncertainImpossible.push(i);}
 for(let i=0;i<3;i++)for(let j=i+1;j<3;j++)for(let a=0;a<sizes[i];a++)for(let b=0;b<sizes[j];b++){
  const fixed={[i]:a,[j]:b},d=delta(expectation(payoffs,fixed),utility),weak=d[i]>=-epsilon&&d[j]>=-epsilon&&(d[i]>epsilon||d[j]>epsilon),strict=d[i]>epsilon&&d[j]>epsilon;
  if(weak)pair.push({actors:[i,j],actions:[a,b],delta:d,strict,bothHunters:i!==runner&&j!==runner,bothChanged:policy[i][a]!==1&&policy[j][b]!==1});
 }
 for(const i of localImpossible)for(let a=0;a<sizes[i];a++){
  const fixed={[i]:a},d=delta(expectation(payoffs,fixed),utility),dw=delta(expectation(win,fixed),baseWin),dr=delta(expectation(rank,fixed),baseRank);
  if(Math.abs(d[i])<=epsilon&&teams.some(j=>j!==i&&Math.abs(dw[j])>epsilon))king.push({actor:i,action:a,delta:d,winDelta:dw,rankDelta:dr,rankNeutral:Math.abs(dr[i])<=epsilon,rankGain:dr[i]>epsilon});
 }
 return {utility,baseWin,baseRank,localImpossible,uncertainImpossible,pair,king,strongImpossible:"unknown",correlatedMixtures:"not-tested"};
}
