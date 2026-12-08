// One-step three-team general-sum game, independent hunters; synthetic comparison only.
function payoff(c,a){
 const [r,h1,h2]=a,{risk,cost,weight,split}=c;
 const p=risk[r][h1],q=risk[r][h2],both=p*q,none=(1-p)*(1-q);
 const credits=split==="half"?[p*(1-q)+both/2,q*(1-p)+both/2]:[p,q];
 return {u:[none*(1+weight*r),credits[0]-cost*h1,credits[1]-cost*h2],capture:1-none,both,credits};
}

function evaluate(c){
 if(!["half","full"].includes(c.split)||!Number.isFinite(c.cost)||c.cost<0||!Number.isFinite(c.weight)||c.weight<0||!Array.isArray(c.risk)||c.risk.length!==2||c.risk.some(row=>!Array.isArray(row)||row.length!==2||row.some(x=>!Number.isFinite(x)||x<0||x>1)))throw Error("config");
 const cells=[];for(let r=0;r<2;r++)for(let a=0;a<2;a++)for(let b=0;b<2;b++){const actions=[r,a,b];cells.push({actions,...payoff(c,actions)});}
 for(const x of cells){if(c.split==="half"&&Math.abs(x.credits[0]+x.credits[1]-x.capture)>1e-9)throw Error("credit conservation");}
 function regrets(p){const v=[0,0,0],best=Array.from({length:3},()=>[0,0]);for(const x of cells){const w=x.actions.map((a,i)=>a?p[i]:1-p[i]);for(let i=0;i<3;i++){v[i]+=w.reduce((a,b)=>a*b,1)*x.u[i];best[i][x.actions[i]]+=w.filter((_,j)=>j!==i).reduce((a,b)=>a*b,1)*x.u[i];}}return v.map((u,i)=>Math.max(0,...best[i].map(x=>x-u)));}
 const pure=cells.filter(x=>Math.max(...regrets(x.actions))<1e-9).map(x=>({actions:x.actions,u:x.u,both:x.both,capture:x.capture}));
 const step=[0,.25,.5,.75,1];let best=Infinity,profiles=[];for(const a of step)for(const b of step)for(const d of step){const p=[a,b,d],v=Math.max(...regrets(p));if(v<best-1e-9){best=v;profiles=[p];}else if(Math.abs(v-best)<=1e-9)profiles.push(p);}
 return {pure,bestGridRegret:best,gridProfiles:profiles};
}

function checks(){const c={risk:[[.1,.4],[.45,.1]],cost:.1,weight:1,split:"half"};const out=[];const chk=(n,v)=>{if(!v)throw Error(n);out.push(n);};const a=payoff({...c,risk:[[1,1],[1,1]]},[0,0,0]);chk("simultaneous-half",a.credits.every(x=>x===.5));chk("full-control",payoff({...c,split:"full",risk:[[1,1],[1,1]]},[0,0,0]).credits.every(x=>x===1));chk("zero-capture",payoff({...c,risk:[[0,0],[0,0]]},[1,0,0]).u[0]===2);chk("single-capture",payoff({...c,risk:[[0,1],[0,1]]},[0,1,0]).credits[0]===1);chk("hunter-symmetry",JSON.stringify(payoff(c,[0,1,0]).credits)===JSON.stringify(payoff(c,[0,0,1]).credits.reverse()));chk("pure-when-cost-high",evaluate({...c,cost:2}).pure.length>0);chk("grid-regret-nonnegative",evaluate(c).bestGridRegret>=0);chk("invalid-risk",(()=>{try{evaluate({...c,risk:[[2,0],[0,0]]});return false;}catch(e){return e.message==="config";}})());return out;}

function grid(){const rows=[];const risks={cross:[[.1,.4],[.45,.1]],missionRisk:[[.1,.2],[.4,.6]],travelRisk:[[.4,.6],[.1,.2]]};for(const [name,risk] of Object.entries(risks))for(const cost of [0,.05,.15,.3])for(const weight of [0,.5,1,2])for(const split of ["half","full"]){const c={name,risk,cost,weight,split};rows.push({...c,...evaluate(c)});}return rows;}

function summary(rows){return ["half","full"].map(split=>{const a=rows.filter(x=>x.split===split);return {split,n:a.length,pure:a.filter(x=>x.pure.length>0).length,noPure:a.filter(x=>!x.pure.length).length,gridExact:a.filter(x=>x.bestGridRegret<1e-9).length,maxGridRegret:Math.max(...a.map(x=>x.bestGridRegret))};});}
const cases=checks(),rows=grid();console.log(JSON.stringify({cases,summary:summary(rows),rows},null,2));
