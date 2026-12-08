// Research-only integer score candidates; values are in half-point units.
function experiment(){
 // All values are in half-point units, T=4 and K=8 illustrative points.
 // No real capture, mission or resource events; input is an abstract normal outcome.
 function inning(teams,runner,L,capturers,mission,mode,Q,bonus,penalty){
  if(!["fixed","time","hybrid"].includes(mode)||![2,3].includes(teams)||!Number.isInteger(L)||L<0||L>4||!Number.isInteger(runner)||runner<0||runner>=teams||new Set(capturers).size!==capturers.length||capturers.some(i=>!Number.isInteger(i)||i<0||i>=teams||i===runner)||(L===4?capturers.length!==0:!capturers.length))throw Error("outcome");
  const values=Array(teams).fill(0);values[runner]=4*L;
  const pool=teams===2?4*(4-L):L===4?0:mode==="fixed"?2*Q:mode==="time"?Q*(4-L)/2:Q+Q*(4-L)/4;
  if(capturers.length)for(const i of capturers)values[i]=pool/capturers.length;
  values[runner]+=2*(bonus*mission.sub-penalty*mission.mainFailed);
  if(!values.every(Number.isInteger))throw Error("noninteger");
  return {values,pool};
 }
 function evaluate(teams,log,mode,Q,bonus,penalty){
  if(log.length!==teams||new Set(log.map(x=>x.runner)).size!==teams||log.some(x=>x.kind!=="normal"))return null;
  const R=Array(teams).fill(0),H=Array(teams).fill(0);
  for(const x of log){const v=inning(teams,x.runner,x.L,x.capturers,x.mission,mode,Q,bonus,penalty);
   for(let i=0;i<teams;i++)if(i===x.runner)R[i]+=v.values[i];else H[i]+=v.values[i];
  }
  const rank=R.map((x,i)=>(teams-1)*x+H[i]);const top=Math.max(...rank);
  return {R,H,rank,winners:rank.flatMap((x,i)=>x===top?[i]:[])};
 }
 function options(teams,runner){const hunters=Array.from({length:teams},(_,i)=>i).filter(i=>i!==runner);
  const subsets=hunters.map(x=>[x]);if(teams===3)subsets.push(hunters);
  return [{runner,L:4,capturers:[],kind:"normal"},...([1,3].flatMap(L=>subsets.map(capturers=>({runner,L,capturers,kind:"normal"}))))].map(x=>({...x,mission:{sub:0,mainFailed:0}}));}
 const cases=[],ck=(n,v)=>{if(!v)throw Error(n);cases.push(n);};
 ck("two-complement",Array.from({length:5},(_,L)=>inning(2,0,L,L===4?[]:[1],{sub:0,mainFailed:0},"time",8,0,0)).every(x=>x.values.reduce((s,y)=>s+y,0)===16));
 ck("three-single",inning(3,0,1,[1],{sub:0,mainFailed:0},"fixed",8,0,0).values[1]===16);
 ck("three-split",inning(3,0,1,[1,2],{sub:0,mainFailed:0},"fixed",8,0,0).values[1]===8);
 ck("cap-zero",inning(3,0,4,[],{sub:0,mainFailed:0},"fixed",8,0,0).pool===0);
 ck("exact-tie",evaluate(3,[0,1,2].map(i=>options(3,i)[0]),"fixed",8,0,0).winners.length===3);
 ck("exception-no-rank",evaluate(3,[0,1,2].map(i=>({...options(3,i)[0],kind:i===0?"exception":"normal"})),"fixed",8,0,0)===null);
 ck("partial-no-rank",evaluate(3,[options(3,0)[0]],"fixed",8,0,0)===null);
 ck("resource-independent",JSON.stringify(evaluate(3,[0,1,2].map(i=>({...options(3,i)[0],resources:999})),"fixed",8,0,0))===JSON.stringify(evaluate(3,[0,1,2].map(i=>options(3,i)[0]),"fixed",8,0,0)));
 const rows=[];for(const teams of [2,3])for(const mode of teams===2?["time"]:["fixed","time","hybrid"])for(const Q of teams===2?[8]:[8,16])for(const bonus of [0,1,2])for(const penalty of [0,1,2]){
  let logs=[[]];for(let i=0;i<teams;i++)logs=logs.flatMap(x=>options(teams,i).map(y=>[...x,y]));
  let tie=0,changed=0,subGain=0,penaltyChanged=0;
  for(const log of logs){const a=evaluate(teams,log,mode,Q,bonus,penalty);if(a.winners.length>1)tie++;
   const sub=log.map((x,i)=>i===0?{...x,mission:{sub:1,mainFailed:0}}:x);
   const failed=log.map((x,i)=>i===0?{...x,mission:{sub:0,mainFailed:1}}:x);
   const b=evaluate(teams,sub,mode,Q,bonus,penalty),c=evaluate(teams,failed,mode,Q,bonus,penalty);
   if(JSON.stringify(a.winners)!==JSON.stringify(b.winners))changed++;
   if(JSON.stringify(a.winners)!==JSON.stringify(c.winners))penaltyChanged++;
   if(b.rank[0]<a.rank[0]||c.rank[0]>a.rank[0])throw Error("mission monotonicity");
   subGain+=b.rank[0]-a.rank[0];
  }
  rows.push({teams,mode,Q,bonus,penalty,logs:logs.length,tie,changed,penaltyChanged,subGain:subGain/logs.length});
 }
 ck("invalid-mode",(()=>{try{inning(3,0,1,[1],{sub:0,mainFailed:0},"typo",8,0,0);return false;}catch(e){return e.message==="outcome";}})());
 ck("grid",rows.length===63);
 ck("zero-mission",rows.filter(x=>x.bonus===0).every(x=>x.changed===0)&&rows.filter(x=>x.penalty===0).every(x=>x.penaltyChanged===0));
 return {cases,rows,summary:rows.filter(x=>x.bonus===1&&x.penalty===1).map(({teams,mode,Q,logs,tie,changed,penaltyChanged})=>({teams,mode,Q,logs,tie,changed,penaltyChanged}))};
}
console.log(JSON.stringify(experiment(),null,2));
