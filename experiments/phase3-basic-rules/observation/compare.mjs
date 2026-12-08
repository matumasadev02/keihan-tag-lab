// Research-only baseline; not adopted rules.

function observation(){
 // synthetic clock; public input only. safety event is delivered independently of slot.
 const times=[0,1,2,3,4,5,6,7,8],samples=[{t:0,zone:"A",station:"a1"},{t:2,zone:"A",station:"a2"},{t:5,zone:"B",station:"b1"}];
 function frames({period,grain,maxAge,missing,privateSub,safety,leaky=false}){const out=[];for(const t of times){if(t%period===0){const x=samples.filter(x=>x.t<=t&&!(missing&&x.t===5)).at(-1);const valid=x&&t-x.t<=maxAge;out.push({t,kind:"location",sampleTime:valid?x.t:null,value:valid?x[grain]:null,...(leaky?{accepted:privateSub}:{})});}if(safety===t)out.push({t,kind:"safety"});}return out;}
 const rows=[];for(const period of [2,4])for(const grain of ["station","zone"])for(const missing of [false,true]){const c={period,grain,maxAge:2,missing,safety:3},a=frames({...c,privateSub:false}),b=frames({...c,privateSub:true});rows.push({...c,frames:a,privateEqual:JSON.stringify(a)===JSON.stringify(b),valid:a.filter(x=>x.kind==="location"&&x.value!==null).length,unknown:a.filter(x=>x.kind==="location"&&x.value===null).length});}
 const tests=[];const check=(n,v)=>{if(!v)throw Error(n);tests.push(n);};
 check("private-pairs",rows.every(x=>x.privateEqual));check("negative-control",JSON.stringify(frames({period:2,grain:"station",maxAge:2,privateSub:false,leaky:true}))!==JSON.stringify(frames({period:2,grain:"station",maxAge:2,privateSub:true,leaky:true})));check("safety-outside-slot",rows.every(x=>x.frames.some(y=>y.kind==="safety"&&y.t===3)));check("unknown-not-current",rows.every(x=>x.frames.filter(y=>y.kind==="location"&&y.value===null).every(y=>y.sampleTime===null)));check("stale",rows.filter(x=>x.missing).every(x=>x.unknown>0));check("fixed-slot",rows.every(x=>x.frames.filter(y=>y.kind==="location").every(y=>y.t%x.period===0)));return {tests,rows};
}
console.log(JSON.stringify(observation(),null,2));
