// Research-only fixed release fixture; no online location or real coordinates.
import * as api from '../../../engine/adjudication/adjudicate.mjs';
function observation(api){
 // A release slot has an immutable past; only received samples known at that slot are eligible.
 function release({t,period,grain,maxAge,samples,publicMain,publicPhase,safetyNotice=null,privateState,recipient}){
  if(!Number.isSafeInteger(t)||t<0||![2,4].includes(period)||!["point","zone"].includes(grain)||!Number.isSafeInteger(maxAge)||maxAge<0)throw Error("settings");
  if(t%period!==0)return null;
  const known=samples.filter(x=>x.receipt<=t&&x.sample<=x.receipt&&x.sample<=t&&x.verified);
  const newest=Math.max(-1,...known.map(x=>x.sample)), candidates=known.filter(x=>x.sample===newest);
  const conflicting=new Set(candidates.map(x=>JSON.stringify([x.zone,x.point,x.error]))).size>1;
  const a=candidates[0],fresh=a&&t-a.sample<=maxAge&&!conflicting;
  // Only an already validated region; point error may span regions, so neither is guessed.
  const location=fresh&&(grain==="point"?a.error==="point":a.error!=="crossing")?{sampleTime:a.sample,value:grain==="point"?a.point:a.zone}:{sampleTime:null,value:null};
  return {...api.publicFrame({tick:t,publicMain,publicPhase,safetyNotice}),location};
 }
 const pub={publicMain:{id:"m",kind:"example",condition:"fixed",deadline:12},publicPhase:"running"};
 const base=[{sample:0,receipt:0,zone:"A",point:"a1",error:"point",verified:true},{sample:2,receipt:5,zone:"A",point:"a2",error:"region",verified:true},{sample:5,receipt:6,zone:"B",point:"b1",error:"crossing",verified:true}];
 const variants={normal:base,missing:base.slice(0,2),duplicate:[...base,{...base[1]}],conflict:[...base,{...base[1],point:"other"}],unverified:[...base,{sample:6,receipt:6,zone:"C",point:"c1",error:"point",verified:false}],future:[...base,{sample:8,receipt:2,zone:"C",point:"c1",error:"point",verified:true}]};
 const rows=[],checks=[];const ck=(n,v)=>{if(!v)throw Error(n);checks.push(n);};
 const privateA={accepted:false,balance:0,pending:true,mainLocallyAchieved:false},privateB={accepted:true,balance:4,pending:false,mainLocallyAchieved:true};
 const frames=(c,privateState,recipient)=>Array.from({length:9},(_,t)=>release({...c,t,...pub,privateState,recipient})).filter(Boolean);
 for(const period of [2,4])for(const grain of ["point","zone"])for(const [variant,samples] of Object.entries(variants)){
  const c={period,grain,maxAge:3,samples},a=frames(c,privateA,"H1"),b=frames(c,privateB,"H1"),d=frames(c,privateA,"H2");
  const equal=JSON.stringify(a)===JSON.stringify(b)&&JSON.stringify(a)===JSON.stringify(d);if(!equal)throw Error("private leak");
  rows.push({period,grain,variant,valid:a.filter(x=>x.location.value!==null).length,unknown:a.filter(x=>x.location.value===null).length,equal,frames:a});
 }
 const at=(variant,grain,t)=>release({t,period:2,grain,maxAge:3,samples:variants[variant],...pub});
 ck("late-not-backdated",at("normal","zone",4).location.value===null);
 ck("late-received-fresh",release({t:5,period:2,grain:"zone",maxAge:3,samples:base,...pub})===null);
 ck("uncertain-crossing",at("normal","zone",6).location.value===null);
 ck("region-not-point",release({t:4,period:2,grain:"point",maxAge:3,samples:[{...base[1],receipt:4}],...pub}).location.value===null);
 ck("region-valid",release({t:4,period:2,grain:"zone",maxAge:3,samples:[{...base[1],receipt:4}],...pub}).location.value==="A");
 ck("conflicting-same-sample",release({t:4,period:2,grain:"zone",maxAge:3,samples:[{...base[1],receipt:4},{...base[1],receipt:4,point:"other"}],...pub}).location.value===null);
 ck("duplicate-invariant",rows.filter(x=>x.variant==="duplicate").every(x=>JSON.stringify(x.frames)===JSON.stringify(rows.find(y=>y.period===x.period&&y.grain===x.grain&&y.variant==="normal").frames)));
 ck("future-invariant",rows.filter(x=>x.variant==="future").every(x=>JSON.stringify(x.frames)===JSON.stringify(rows.find(y=>y.period===x.period&&y.grain===x.grain&&y.variant==="normal").frames)));
 ck("unverified-invariant",rows.filter(x=>x.variant==="unverified").every(x=>JSON.stringify(x.frames)===JSON.stringify(rows.find(y=>y.period===x.period&&y.grain===x.grain&&y.variant==="normal").frames)));
 ck("private-pairs",rows.length===24&&rows.every(x=>x.equal));
 ck("negative-control",JSON.stringify({...at("normal","zone",2),private:privateA})!==JSON.stringify({...at("normal","zone",2),private:privateB}));
 ck("safety-separate",api.publicFrame({tick:3,...pub,safetyNotice:"stop"}).safetyNotice==="stop");
 return {checks,rows,summary:{settings:rows.length,privatePairs:rows.filter(x=>x.equal).length,recipientPairs:rows.filter(x=>x.equal).length}};
}
console.log(JSON.stringify(observation(api),null,2));
