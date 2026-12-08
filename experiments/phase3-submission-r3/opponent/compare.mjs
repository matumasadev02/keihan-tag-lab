// Synthetic zero-sum two-team game; not a real capture model or adopted score.
function matrix(M){
 const [[a,b],[c,d]]=M,den=a-b-c+d;
 const choices=[0,1],other=[0,1];
 if(Math.abs(den)>1e-12){const p=(d-c)/den,q=(d-b)/den;if(p>=0&&p<=1)choices.push(p);if(q>=0&&q<=1)other.push(q);}
 const lower=p=>Math.min(p*a+(1-p)*c,p*b+(1-p)*d);
 const upper=q=>Math.max(q*a+(1-q)*b,q*c+(1-q)*d);
 const p=choices.reduce((best,x)=>lower(x)>lower(best)+1e-12?x:best,0);
 const q=other.reduce((best,x)=>upper(x)<upper(best)-1e-12?x:best,0);
 if(Math.abs(lower(p)-upper(q))>1e-9)throw Error("minimax");
 return {p,q,value:lower(p)};
}

function solve(c,policy="optimal"){
 const {H,quota,risk,qSuccess,weight}=c;
 const memo=new Map();
 function dp(t,b){
  if(!t)return {value:0,survival:0,success:0,requests:0,capture:0,mixed:0};
  const key=[t,b].join(",");if(memo.has(key))return memo.get(key);
  const cells=[0,1].map(i=>[0,1].map(j=>{
   const request=Number(i===1&&b>0);
   const prob=risk[request][j],s=1-prob,next=dp(t-1,b-request);
   const success=s*(request*qSuccess+next.success),survival=s*(1+next.survival);
   return {value:survival+weight*success,survival,success,requests:request+s*next.requests,capture:prob+s*next.capture,mixed:s*next.mixed};
  }));
  const M=cells.map(row=>row.map(x=>x.value));
  let {p,q,value}=matrix(M);
  if(policy!=="optimal"){p=policy==="travel"||b===0?1:0;q=M[p===1?0:1][0]<=M[p===1?0:1][1]?1:0;value=M[p===1?0:1][q===1?0:1];}
  // At zero quota both rows are the same physical action; no fictitious mixing.
  if(b===0)p=1;
  const result={value,survival:0,success:0,requests:0,capture:0,mixed:Number(b>0&&p>1e-9&&p<1-1e-9),travelProbability:p,chaseProbability:q};
  for(let i=0;i<2;i++)for(let j=0;j<2;j++){const w=(i===0?p:1-p)*(j===0?q:1-q);for(const k of ["survival","success","requests","capture","mixed"])result[k]+=w*cells[i][j][k];}
  if(Math.abs(result.value-result.survival-weight*result.success)>1e-8||result.requests>b+1e-9||result.capture>1+1e-9||result.success>result.requests+1e-9)throw Error("invariant");
  memo.set(key,result);return result;
 }
 return dp(H,quota);
}

function checks(){const a={H:3,quota:2,risk:[[.1,.4],[.45,.1]],qSuccess:.5,weight:1};const out=[];const check=(n,v)=>{if(!v)throw Error(n);out.push(n);};const near=(a,b)=>Math.abs(a-b)<1e-9;const m=matrix([[1,0],[0,1]]);check("matching-pennies",near(m.p,.5)&&near(m.q,.5)&&near(m.value,.5));check("pure-saddle",near(matrix([[3,2],[1,0]]).value,2));check("constant",near(matrix([[2,2],[2,2]]).value,2));check("zero-horizon",solve({...a,H:0}).value===0);check("zero-quota",solve({...a,quota:0}).requests===0);check("certain-capture",solve({...a,risk:[[1,1],[1,1]]}).capture===1&&solve({...a,risk:[[1,1],[1,1]]}).value===0);check("no-capture",near(solve({...a,risk:[[0,0],[0,0]]}).value,4));check("single-step-travel",near(solve({...a,H:1,quota:0}).value,.6));check("dominance",solve(a).value+1e-9>=Math.max(solve(a,"travel").value,solve(a,"request").value));return out;}

function grid(){const risks={cross:[[.1,.4],[.45,.1]],missionRisk:[[.1,.2],[.4,.6]],travelRisk:[[.4,.6],[.1,.2]]};const rows=[];for(const H of [1,3,6])for(const quota of [0,1,2,6])for(const qSuccess of [.25,.75])for(const weight of [0,1,2])for(const [name,risk] of Object.entries(risks)){const c={H,quota,qSuccess,weight,risk};const opt=solve(c),travel=solve(c,"travel"),request=solve(c,"request");if(opt.value+1e-9<Math.max(travel.value,request.value))throw Error("dominance");rows.push({...c,name,opt,travel,request});}return rows;}

function summary(rows){return ["cross","missionRisk","travelRisk"].map(name=>{const a=rows.filter(x=>x.name===name&&x.quota>0),avg=f=>a.reduce((s,x)=>s+f(x),0)/a.length;return {name,n:a.length,mixed:a.filter(x=>x.opt.travelProbability>1e-9&&x.opt.travelProbability<1-1e-9).length,meanRequests:avg(x=>x.opt.requests),meanCapture:avg(x=>x.opt.capture),gain:avg(x=>x.opt.value-Math.max(x.travel.value,x.request.value))};});}
const cases=checks(),rows=grid(); console.log(JSON.stringify({cases,summary:summary(rows),rows},null,2));
