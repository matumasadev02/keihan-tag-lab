// Research only: classified outcomes and abstract public attributes.
function publication(){
 // Proposed release contract only. No actual locations, identity or device telemetry.
 const slots=[4,8,12], deadline=4;
 function release({status,attribution,resolved,localTime,secret,recipient,mode}){
  if(!["achieved","failed","expired","interrupted"].includes(status)||!["player","non-player","undetermined"].includes(attribution)||!["immediate","fixed"].includes(mode))throw Error("input");
  const visibleAt=mode==="immediate"?resolved:slots.find(t=>t>=deadline&&t>=resolved);
  return slots.map(t=>{
   const known=visibleAt!==undefined&&t>=visibleAt;
   return {t,main:t<deadline?"active":known?status:"pending",penalty:known&&status==="failed"&&attribution==="player"?"approved-extra-attribute":null};
  });
 }
 const rows=[],checks=[],ck=(n,v)=>{if(!v)throw Error(n);checks.push(n);};
 for(const mode of ["immediate","fixed"])for(const status of ["achieved","failed","expired","interrupted"])for(const attribution of ["player","non-player","undetermined"])for(const resolved of [2,5,9,13]){
  const args={mode,status,attribution,resolved,localTime:1,secret:{sub:"accepted",balance:2},recipient:"H1"};
  const a=release(args),b=release({...args,localTime:2,secret:{sub:null,balance:0},recipient:"H2"});
  if(JSON.stringify(a)!==JSON.stringify(b))throw Error("private difference");
  rows.push({mode,status,attribution,resolved,frames:a});
 }
 // Independent immediate result event (not a scheduled frame) intentionally exposes timing.
 const immediate=(x)=>({t:x.resolved,status:x.status});
 const fixed=(x)=>release({...x,mode:"fixed"});
 const early={status:"achieved",attribution:"undetermined",resolved:1},later={...early,resolved:3};
 ck("timing-negative-control",JSON.stringify(immediate(early))!==JSON.stringify(immediate(later)));
 ck("fixed-early-pair",JSON.stringify(fixed(early))===JSON.stringify(fixed(later)));
 ck("unknown-no-penalty",rows.filter(x=>x.attribution!=="player").every(x=>x.frames.every(y=>y.penalty===null)));
 ck("nonfailure-no-penalty",rows.filter(x=>x.status!=="failed").every(x=>x.frames.every(y=>y.penalty===null)));
 ck("late-pending",fixed({status:"failed",attribution:"player",resolved:5})[0].main==="pending");
 ck("late-not-backdated",fixed({status:"failed",attribution:"player",resolved:5})[0].penalty===null);
 ck("resolved-failure",fixed({status:"failed",attribution:"player",resolved:5})[1].penalty==="approved-extra-attribute");
 ck("never-resolved",fixed({status:"failed",attribution:"player",resolved:13}).every(x=>x.main==="pending"&&x.penalty===null));
 ck("grid",rows.length===96);
 return {checks,rows,summary:{pairs:rows.length,penaltyRows:rows.filter(x=>x.frames.some(y=>y.penalty)).length}};
}
console.log(JSON.stringify(publication(),null,2));
