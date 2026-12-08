// Synthetic comparison only; no production state transitions or adopted parameters.
function run(cfg, bits, policy) {
  let totalUsed=0, attempts=0, successes=0, goodSuccess=0, utility=0, expired=0, rejected=0, timedOut=0, abandon=0, requests=0, unavailable=0;
  const perRole=[];
  for(let role=0;role<2;role++){
    let t=0, used=0, draw=0, roleAttempts=0, roleSuccess=0;
    const cap=12, parent=cfg.parent?8:cap;
    while(t<parent && (cfg.budget===0 || (cfg.scope==="inning"?used<cfg.budget:totalUsed<2*cfg.budget))){
      const req=t, present=req+1; requests++;
      if(present>=parent){unavailable++;break;}
      if(draw>=4)throw Error("candidate sequence exhausted");
      const good=Boolean(bits & (1<<(role*4+draw++)));
      attempts++;roleAttempts++;
      const mode=good||policy==="all"?"complete":policy;
      let end=mode==="complete"?present+1+(good?cfg.duration:1):mode==="reject"?present+1:present+2;
      let outcome=mode==="complete"?"success":mode==="reject"?"reject":mode==="abandon"?"abandon":"timeout";
      if(end>=parent){end=parent;outcome="expired";}
      if(outcome==="success"){successes++;roleSuccess++;goodSuccess+=Number(good);utility+=good?2:1;}
      else if(outcome==="expired")expired++;
      else if(outcome==="abandon")abandon++;
      else if(outcome==="reject")rejected++;
      else if(outcome==="timeout")timedOut++;
      else throw Error("unknown outcome");
      const charge=outcome!=="expired"||cfg.expiry==="consume";
      if(charge){used++;totalUsed++;}
      const finalized=end+cfg.lag;
      const cd=cfg.exempt&&outcome==="success"?0:cfg.cooldown;
      const anchor=cfg.anchor==="request"?req:cfg.anchor==="presentation"?present:finalized;
      t=Math.max(finalized+1,anchor+1+cd);
    }
    perRole.push({used,attempts:roleAttempts,successes:roleSuccess});
  }
  return {attempts,successes,goodSuccess,utility,expired,rejected,timedOut,abandon,requests,unavailable,totalUsed,firstUsed:perRole[0].used,secondUsed:perRole[1].used,firstAttempts:perRole[0].attempts,secondAttempts:perRole[1].attempts};
}

function summarize(cfg,policy){
 const totals={};for(let bits=0;bits<256;bits++){const x=run(cfg,bits,policy);for(const [k,v] of Object.entries(x))totals[k]=(totals[k]||0)+v;}
 return Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,v/256]));
}

function main(){
 const base={cooldown:2,budget:2,scope:"inning",anchor:"end",exempt:false,expiry:"consume",lag:0,duration:3,parent:false};
 const cases={
 A0:{...base,cooldown:0,budget:0},
 A1:{...base,budget:0},
 A2:{...base,cooldown:0},
 A3:base,
 request:{...base,anchor:"request"},
 presentation:{...base,anchor:"presentation"},
 exempt:{...base,exempt:true},
 lag1:{...base,lag:1},
 short:{...base,duration:1},
 match:{...base,scope:"match"},
 parentConsume:{...base,parent:true},
 parentRelease:{...base,parent:true,expiry:"release"},
 matchConsume:{...base,scope:"match",parent:true},
 matchRelease:{...base,scope:"match",parent:true,expiry:"release"}
 };
 const policies=["all","reject","abandon","timeout"];
 const rows=[];for(const [name,cfg] of Object.entries(cases))for(const policy of policies)rows.push({name,policy,...summarize(cfg,policy)});
 const pick=(name,policy)=>rows.find(x=>x.name===name&&x.policy===policy);
 if(rows.length!==56)throw Error("row count");
 for(const x of rows){
   if(x.successes>x.attempts||x.goodSuccess>x.successes||x.totalUsed>x.attempts||x.requests<x.attempts||x.attempts!==x.successes+x.expired+x.rejected+x.timedOut+x.abandon)throw Error("conservation");
   if(x.name!=="A0"&&x.name!=="A1"&&x.totalUsed>4)throw Error("budget");
 }
 const zero={...base};
 const timeout=run(zero,0,"timeout"), reject=run(zero,0,"reject");
 if(timeout.rejected!==0||timeout.timedOut!==4||reject.rejected!==4||reject.timedOut!==0)throw Error("termination distinction");
 if(pick("A0","all").successes<pick("A3","all").successes)throw Error("control");
 if(pick("matchRelease","all").totalUsed>pick("matchConsume","all").totalUsed)throw Error("expiry example");
 return rows;
}

console.log(JSON.stringify(main(), null, 2));
