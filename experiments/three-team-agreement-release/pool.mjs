// Research-only single-capture accounting; no live agreement state or authorization.
// Candidate F1/F2 reductions follow #10; F3 and simultaneous capture remain unresolved.
export function releasePool({Q,variant,share=3,captureTick,agreedAt=null,releaseAt=null,sharingStoppedAt=null}){
 const tick=x=>Number.isSafeInteger(x)&&x>=0,optional=x=>x===null||tick(x);
 if(!Number.isSafeInteger(Q)||Q<0||Q%10!==0||Q>Math.floor(Number.MAX_SAFE_INTEGER/10)||!["Eprime","F1","F2","expiry"].includes(variant)||![2,3].includes(share)||!tick(captureTick)||![agreedAt,releaseAt,sharingStoppedAt].every(optional))throw Error("invalid input");
 if((variant==="F1"||variant==="F2")&&share!==3)throw Error("F baseline share30 only");
 const unresolved=why=>({kind:"unresolved",why});
 if(agreedAt===captureTick)return unresolved("consent-capture-boundary");
 const agreed=agreedAt!==null&&agreedAt<captureTick;
 if(releaseAt!==null&&(agreedAt===null||releaseAt<agreedAt))return unresolved("release-without-consent");
 if(variant!=="Eprime"&&agreed&&releaseAt===captureTick)return unresolved("release-capture-boundary");
 // E' has no release of distribution duty; releaseAt for E' is not a legal operation.
 if(variant==="Eprime"&&releaseAt!==null)return unresolved("fixed-obligation");
 const released=agreed&&releaseAt!==null&&releaseAt<captureTick;
 let captor=agreed?Q*(10-share)/10:Q,partner=agreed?Q*share/10:0;
 if(released){captor=variant==="F1"?Q*7/10:variant==="F2"?Q/2:Q;partner=0;}
 const consumed=Q-captor-partner;
 if([captor,partner,consumed].some(x=>!Number.isSafeInteger(x)||x<0)||captor+partner+consumed!==Q)throw Error("conservation");
 return {kind:"accounted",captor,partner,consumed,agreed,released};
}
