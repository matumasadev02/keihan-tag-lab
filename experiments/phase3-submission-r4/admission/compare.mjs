// Research-only synthetic boundary check, not adopted parameters or production code.
function admission(){
 // Synthetic candidate list and trusted times. No actual mission or location data.
 function decide({now,cap,ready,held,candidates}){
  if(typeof held!=="boolean"||![now,cap,ready].every(Number.isSafeInteger)||now<0||cap<0||ready<0||!Array.isArray(candidates)||candidates.some(x=>!Number.isSafeInteger(x.length)||x.length<1||typeof x.safe!=="boolean"))throw Error("input");
  if(held||now<ready)return "not-ready";
  if(now>=cap||!candidates.length||!candidates.every(x=>x.safe&&now+x.length<=cap))return "no-offer";
  return "eligible";
 }
 const rows=[];for(const remaining of [0,1,2,3])for(const wait of [0,1])for(const held of [false,true])for(const candidates of [[],[{length:1,safe:true}],[{length:1,safe:true},{length:3,safe:true}],[{length:1,safe:true},{length:1,safe:false}]]){
  const now=10,cap=now+remaining,ready=now+wait;const v=decide({now,cap,ready,held,candidates});rows.push({remaining,wait,held,candidates,v});
 }
 const checks=[];const ck=(n,v)=>{if(!v)throw Error(n);checks.push(n);};const base={now:10,cap:13,ready:10,held:false,candidates:[{length:3,safe:true}]};
 ck("boundary",decide(base)==="eligible"&&decide({...base,cap:12})==="no-offer");ck("empty",decide({...base,candidates:[]})==="no-offer");ck("all-not-filter",decide({...base,candidates:[{length:1,safe:true},{length:4,safe:true}]})==="no-offer");ck("unsafe",decide({...base,candidates:[{length:1,safe:false}]})==="no-offer");ck("held",decide({...base,held:true})==="not-ready");ck("wait",decide({...base,ready:11})==="not-ready");ck("cap",decide({...base,now:13})==="no-offer");ck("invalid",(()=>{try{decide({...base,candidates:[{length:0,safe:true}]});return false;}catch(e){return e.message==="input";}})());
 ck("invalid-held",(()=>{try{decide({...base,held:"false"});return false;}catch(e){return e.message==="input";}})());
 return {checks,rows,summary:Object.fromEntries(["eligible","no-offer","not-ready"].map(k=>[k,rows.filter(x=>x.v===k).length]))};
}
console.log(JSON.stringify(admission(),null,2));
