// Fixed mutually exclusive single-capture probabilities; not a dynamic equilibrium.
export function compareRelease({Q,pSelf,pOther,variant,lambda=1}){
 if(!Number.isSafeInteger(Q)||Q<0||Q%10!==0||Q>Math.floor(Number.MAX_SAFE_INTEGER/10)||![pSelf,pOther,lambda].every(Number.isFinite)||pSelf<0||pOther<0||pSelf+pOther>1||lambda<0||!["Eprime","F1","F2","F3","expiry"].includes(variant))throw Error("invalid input");
 // F3: the sole releasing hunter gets 50% if capturing; the other gets 70%.
 const rates={Eprime:[.7,.7],F1:[.7,.7],F2:[.5,.5],F3:[.5,.7],expiry:[1,1]}[variant];
 const before=[Q*(.7*pSelf+.3*pOther),Q*(.3*pSelf+.7*pOther)];
 const after=variant==="Eprime"?[...before]:[Q*rates[0]*pSelf,Q*rates[1]*pOther];
 const delta=after.map((x,i)=>x-before[i]),consumed=Q*(pSelf+pOther)-after[0]-after[1];
 if(!Number.isFinite(consumed)||consumed<-1e-9*Math.max(1,Q))throw Error("conservation");
 return {before,after,delta,relativeDelta:delta[0]-delta[1],weightedDelta:delta[0]-lambda*delta[1],consumed:Math.max(0,consumed),scope:"fixed-exclusive-single-capture"};
}
