import * as api from '../../engine/adjudication/adjudicate.mjs';
// Research-only comparison of a subsequent complete pair/cycle and admission budgets.
function simulate(cfg, api){
  const {teams,limit,excess,cause,policy,bits,available,closed}=cfg;
  if(![2,3].includes(teams)||!["player","system","unknown"].includes(cause)||!["carry","waive","responsibility"].includes(policy))throw Error("config");
  if(!Number.isSafeInteger(limit)||limit<1||limit>3||!Number.isSafeInteger(excess)||excess<0||!Number.isSafeInteger(available)||available<0||typeof closed!=="boolean"||!Number.isSafeInteger(bits)||bits<0||bits>7)throw Error("input");
  const T=10,h0=2,W=1,V=1,fixedReserve=3,unusedBuffer=2,now=20;
  const totalDeadline=now+available+fixedReserve+unusedBuffer;
  const remaining=api.remaining(now,totalDeadline,fixedReserve,unusedBuffer);
  const need=teams*(T+h0+W+V);
  const timeOK=teams===2?api.canReservePair(now,totalDeadline,fixedReserve,unusedBuffer,T,h0,W,V):remaining>=need;
  const starts=closed&&timeOK;
  // This is a comparison of admission costs, not a transfer of points or a verdict on liability.
  const debit=policy==="carry"?excess:policy==="responsibility"&&cause==="player"?excess:0;
  const review=cause==="unknown";
  const treatment=policy==="responsibility"&&review?"review-without-debit":debit?"carry":"waive";
  const affectedLimit=Math.max(0,limit-debit);
  const opportunities=Array.from({length:3},(_,i)=>Boolean(bits&(1<<i)));
  const achievements=n=>opportunities.slice(0,n).filter(Boolean).length;
  const affectedRequests=starts?Math.min(affectedLimit,opportunities.length):0;
  const referenceRequests=starts?Math.min(limit,opportunities.length):0;
  return {starts,remaining,need,debit:starts?Math.min(debit,limit):0,treatment,review,
    recordExcess:excess,unappliedExcess:excess-(starts?Math.min(debit,limit):0),
    roles:starts?Array(teams).fill(1):Array(teams).fill(0),
    affectedRequests,referenceRequests,affectedSuccess:achievements(affectedRequests),referenceSuccess:achievements(referenceRequests),
    lostRequests:referenceRequests-affectedRequests,lostSuccess:achievements(referenceRequests)-achievements(affectedRequests)};
}

function checks(api){
 const base={teams:2,limit:2,excess:1,cause:"system",policy:"responsibility",bits:7,available:28,closed:true};
 const names=[];const check=(n,f)=>{if(!f())throw Error(n);names.push(n);};
 for(const teams of [2,3]){
  const need=14*teams;
  for(const off of [-1,0,1]){
   check(`reserve-${teams}-${off}`,()=>{const x=simulate({...base,teams,available:need+off},api);return x.starts===(off>=0)&&x.roles.every(n=>n===Number(off>=0));});
  }
  check(`unclosed-${teams}`,()=>!simulate({...base,teams,available:need,closed:false},api).starts);
 }
 check("system-no-debit",()=>simulate(base,api).lostRequests===0);
 check("player-carry",()=>simulate({...base,cause:"player"},api).lostRequests===1);
 check("unknown-review",()=>{const x=simulate({...base,cause:"unknown"},api);return x.review&&x.treatment==="review-without-debit"&&x.recordExcess===1&&x.lostRequests===0;});
 check("carry-system-counterexample",()=>simulate({...base,policy:"carry"},api).lostRequests===1);
 check("waive-player-counterexample",()=>simulate({...base,cause:"player",policy:"waive"},api).lostRequests===0);
 check("no-cycle-no-debit",()=>{const x=simulate({...base,available:27,policy:"carry"},api);return x.debit===0&&x.unappliedExcess===1&&x.affectedRequests===0;});
 check("excess-two",()=>simulate({...base,excess:2,cause:"player"},api).affectedRequests===0);
 check("no-guaranteed-success-loss",()=>simulate({...base,bits:1,policy:"carry"},api).lostSuccess===0);
 check("record-not-erased",()=>simulate({...base,policy:"waive"},api).recordExcess===1);
 for(const bad of [{limit:0},{limit:4},{excess:-1},{available:-1},{closed:1},{bits:8}]){check("invalid-"+Object.keys(bad)[0],()=>{try{simulate({...base,...bad},api);return false;}catch(e){return e.message==="input";}});}
 return names;
}

function grid(api){
 const out=[];
 for(const teams of [2,3])for(const excess of [1,2])for(const cause of ["player","system","unknown"])for(const policy of ["carry","waive","responsibility"])for(const offset of [-1,0,1])for(let bits=0;bits<8;bits++){
  const cfg={teams,limit:2,excess,cause,policy,bits,available:14*teams+offset,closed:true};
  out.push({...cfg,...simulate(cfg,api)});
 }
 return out;
}

console.log(JSON.stringify({checks:checks(api),grid:grid(api)},null,2));
