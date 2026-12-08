// Research-only synthetic comparison; no adopted parameters.
function mobility(){
 // Predeclared synthetic itinerary. Price its whole duration once, not independently rounded segments.
 const cost=(ref,actual)=>ref===null?null:Math.max(0,ref-actual);
 function replay(events,initial=2,cap=4){
  let balance=initial,held=0,spent=0,credits=0,active=null,frozen=false;const seen=new Map(),out=[];
  for(const e of events){
   const sig=JSON.stringify(e);if(seen.has(e.id)){out.push(seen.get(e.id)===sig?"retry":"conflict");continue;}seen.set(e.id,sig);
   if(e.kind==="safety"){frozen=true;out.push("exit-allowed");continue;}
   if(e.kind==="grant"){const n=Math.min(e.n,cap-balance-held);balance+=n;credits+=n;out.push("granted");continue;}
   if(e.kind==="start"){
    if(frozen||active){out.push("blocked");continue;}
    const n=e.free?0:cost(e.ref,e.actual);
    if(n===null||n>balance){out.push(n===null?"undefined":"insufficient");continue;}
    balance-=n;held=n;active={trip:e.trip};out.push("reserved");continue;
   }
   if(e.kind==="segment"){out.push(active?.trip===e.trip?"recorded":"blocked");continue;}
   if(e.kind==="end"&&active?.trip===e.trip){
    if(e.reason==="system"||e.reason==="safety"){balance+=held;out.push("released");}
    else if(e.reason==="unknown"){out.push("pending");continue;}
    else if(e.reason==="complete"){spent+=held;out.push("consumed");}
    else throw Error("reason");
    active=null;held=0;continue;
   }
   out.push("blocked");
  }
  if(balance+held+spent!==initial+credits||balance+held>cap||balance<0)throw Error("ledger");
  return {balance,held,spent,credits,frozen,out};
 }
 const start={id:"s",kind:"start",trip:"a",free:false,ref:8,actual:6},end={id:"e",kind:"end",trip:"a",reason:"complete"};
 const check=[];const ck=(n,v)=>{if(!v)throw Error(n);check.push(n);};
 ck("whole",cost(8,6)===2&&cost(3,4)+cost(5,2)===3);
 ck("segmentation",replay([start,end]).spent===replay([start,{id:"1",kind:"segment",trip:"a"},{id:"2",kind:"segment",trip:"a"},end]).spent);
 ck("retry",replay([start,start,end,end]).spent===2);
 ck("conflict",replay([start,{...start,actual:5},end]).out[1]==="conflict");
 ck("undefined",replay([{...start,ref:null}]).out[0]==="undefined");
 ck("free",replay([{...start,free:true,ref:null},end],0).spent===0);
 ck("insufficient",replay([start],0).out[0]==="insufficient");
 ck("safety-zero",replay([{id:"x",kind:"safety"}],0).out[0]==="exit-allowed");
 ck("safety-hold",replay([start,{id:"x",kind:"safety"}]).held===2);
 ck("safety-release",replay([start,{id:"x",kind:"safety"},{...end,reason:"safety"}]).balance===2);
 ck("unknown-hold",replay([start,{...end,reason:"unknown"}]).held===2);
 ck("cap",replay([start,{id:"g",kind:"grant",n:9},{...end,reason:"system"}]).balance===4);
 // Fixed abstract plans; score components kept separate, not a real game.
 const plans=[{id:"ride",progress:3,stops:0,exposure:3,fee:3},{id:"stop",progress:1,stops:2,exposure:1,fee:0}];
 const rows=[];for(const task of [0,1,2])for(const disclosure of [0,1,2])for(const price of [0,1,2]){
  const v=plans.map(p=>({...p,u:p.progress+task*p.stops-disclosure*p.exposure-price*p.fee}));
  rows.push({task,disclosure,price,preferred:v[0].u===v[1].u?"tie":v[0].u>v[1].u?"ride":"stop"});
 }
 return {check,rows,summary:Object.fromEntries(["ride","stop","tie"].map(k=>[k,rows.filter(x=>x.preferred===k).length]))};
}
console.log(JSON.stringify(mobility(),null,2));
