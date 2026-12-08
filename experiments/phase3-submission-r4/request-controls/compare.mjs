// Two abstract runner turns; comparison only; no adopted rules.
function solve(cfg,policy="optimal"){
 const {H,p,low,limit,scope,anchor,exempt,wait}=cfg;
 if(!Number.isSafeInteger(H)||H<0||!Number.isSafeInteger(limit)||limit<0||!Number.isSafeInteger(wait)||wait<0||!["inning","match"].includes(scope)||!["offer","end"].includes(anchor)||typeof exempt!=="boolean"||![p,low].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||!["all","select","optimal"].includes(policy))throw Error("config");
 const memo=new Map(),zero=()=>[0,0,0,0,0,0],add=(v,i,x=1)=>v.map((y,j)=>y+(j===i?x:0)),mix=(a,b,q)=>a.map((x,i)=>q*x+(1-q)*b[i]);
 // utility, success, offers (first inning), offers (second), rejects, abandoned
 function dp(i,t,b,c,phase,g=0,k=0){
  if(t===0)return i===1?zero():dp(1,H,scope==="inning"?limit:b,0,"idle");
  const key=[i,t,b,c,phase,g,k].join(",");if(memo.has(key))return memo.get(key);
  const tick=Math.max(0,c-1);
  const end=(success=false)=>dp(i,t-1,b,success&&exempt?0:anchor==="end"?wait:tick,"idle");
  let actions=[];
  if(phase==="idle"){
   if(t>=3&&b>0&&c===0){const cd=anchor==="offer"?wait:0;actions.push(["request",add(mix(dp(i,t-1,b-1,cd,"offer",1),dp(i,t-1,b-1,cd,"offer",0),p),2+i)]);}
   actions.push(["wait",dp(i,t-1,b,tick,"idle")]);
  }else if(phase==="offer"){
   actions.push(["accept",dp(i,t-1,b,tick,"active",g,2)],["reject",add(end(),4)]);
  }else{
   const good=add(add(end(true),0,g?2:1),1);
   const bad=k===1?end():dp(i,t-1,b,tick,"active",g,k-1);
   actions.push(["continue",mix(good,bad,g?.75:low)],["abandon",add(end(),5)]);
  }
  let best=actions[0];if(policy==="select"&&phase==="offer"&&!g)best=actions[1];else if(policy==="optimal")for(const a of actions.slice(1))if(a[1][0]>best[1][0]+1e-12)best=a;
  memo.set(key,best[1]);return best[1];
 }
 const v=dp(0,H,limit,0,"idle");return {utility:v[0],success:v[1],first:v[2],second:v[3],offers:v[2]+v[3],reject:v[4],abandon:v[5]};
}

function checks(){
 const c={H:4,p:1,low:0,limit:1,scope:"inning",anchor:"end",exempt:false,wait:2};
 const out=[];const ck=(n,v)=>{if(!v)throw Error(n);out.push(n);};const near=(a,b)=>Math.abs(a-b)<1e-9;
 ck("two-reset",near(solve(c,"all").utility,3.75)&&solve(c,"all").offers===2);
 ck("match-cap",near(solve({...c,scope:"match"},"all").utility,1.875)&&solve({...c,scope:"match"},"all").offers===1);
 ck("zero-time",solve({...c,H:0}).offers===0);
 ck("short-time",solve({...c,H:2}).offers===0);
 ck("zero-quota",solve({...c,limit:0}).offers===0);
 ck("success-exemption",solve({...c,H:6,limit:6,exempt:true},"all").utility>solve({...c,H:6,limit:6},"all").utility);
 ck("offer-anchor",solve({...c,H:6,limit:6,anchor:"offer"},"all").utility>solve({...c,H:6,limit:6},"all").utility);
 ck("wait-zero",near(solve({...c,H:8,limit:8,wait:0,anchor:"offer"}).utility,solve({...c,H:8,limit:8,wait:0,anchor:"end"}).utility));
 ck("dominance",solve({...c,H:8,p:.25,low:.15,limit:8}).utility+1e-9>=solve({...c,H:8,p:.25,low:.15,limit:8},"select").utility);
 ck("invalid-scope",(()=>{try{solve({...c,scope:"bad"});return false;}catch(e){return e.message==="config";}})());return out;
}

function grid(){
 const rows=[];for(const H of [6,10,14])for(const p of [.25,.75])for(const low of [.15,.45]){
  const settings=[{mode:"A0",limit:2*H,scope:"match",anchor:"end",exempt:false,wait:0},{mode:"A2-inning",limit:2,scope:"inning",anchor:"end",exempt:false,wait:0},{mode:"A2-match",limit:4,scope:"match",anchor:"end",exempt:false,wait:0}];
  for(const anchor of ["offer","end"])for(const exempt of [false,true])settings.push({mode:`A1-${anchor}-${exempt}`,limit:2*H,scope:"match",anchor,exempt,wait:2});
  for(const s of settings){const cfg={H,p,low,...s},all=solve(cfg,"all"),select=solve(cfg,"select"),opt=solve(cfg);
   for(const v of [all,select,opt])if(v.offers>(s.scope==="match"?s.limit:2*s.limit)+1e-9||s.scope==="inning"&&(v.first>s.limit+1e-9||v.second>s.limit+1e-9)||v.success>v.offers+1e-9)throw Error("conservation");
   if(opt.utility+1e-9<Math.max(all.utility,select.utility))throw Error("dominance");rows.push({...cfg,all,select,opt});
  }
 }return rows;
}

function summary(rows){return [...new Set(rows.map(x=>x.mode))].map(mode=>{const a=rows.filter(x=>x.mode===mode),avg=f=>a.reduce((s,x)=>s+f(x),0)/a.length;return {mode,n:a.length,success:avg(x=>x.opt.success),utility:avg(x=>x.opt.utility),offers:avg(x=>x.opt.offers),reject:avg(x=>x.opt.reject),gain:avg(x=>x.opt.utility-x.all.utility),first:avg(x=>x.opt.first),second:avg(x=>x.opt.second)};});}
const cases=checks(),rows=grid();console.log(JSON.stringify({cases,summary:summary(rows),rows},null,2));
