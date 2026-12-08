// Research only: abstract deadline discontinuity, not an operational action policy.
function deadline(){
 // Exact normalized rank-margin comparison; at a main deadline (capture priority) vs one tick after.
 // Both hypothetical normal outcomes; the earlier capture is NOT a suggested player action.
 const rows=[];for(const teams of [2,3])for(const T of [4,90,120])for(const mode of teams===2?["time"]:["fixed","time","hybrid"])for(const Q of teams===2?[8]:[8,16])for(const P of [0,1,2])for(const d of [...new Set([1,Math.floor(T/2),T-2])]){
  const K=8, L0=d,L1=d+1;
  // integer scale 2T; Q in points, pool allocated to one hunter; rank = (teams-1)R+H.
  const runner=(L,failed)=>2*K*L-2*T*P*failed;
  const hunter=L=>teams===2?2*K*(T-L):mode==="fixed"?2*T*Q:mode==="time"?2*Q*(T-L):Q*(2*T-L);
  const ownGain=runner(L1,1)-runner(L0,0);
  const marginGain=(teams-1)*ownGain+hunter(L0)-hunter(L1);
  rows.push({teams,T,mode,Q,P,d,scale:2*T,ownGain,marginGain});
 }
 const cases=[],ck=(n,v)=>{if(!v)throw Error(n);cases.push(n);};
 ck("zero-penalty",rows.filter(x=>x.P===0).every(x=>x.ownGain>0&&x.marginGain>0));
 ck("positive-penalty-counterexample",rows.some(x=>x.T===90&&x.P===1&&x.ownGain<0&&x.marginGain<0));
 ck("equal-own-gain",rows.filter(x=>x.T===4&&x.P===2).every(x=>x.ownGain===0));
 ck("hunter-nonincreasing",rows.every(x=>x.marginGain-(x.teams-1)*x.ownGain>=0));
 ck("long-horizon",rows.filter(x=>x.T>=90&&x.P>0).every(x=>x.ownGain<0&&x.marginGain<0));
 return {cases,rows,summary:[4,90,120].map(T=>{const a=rows.filter(x=>x.T===T&&x.P>0);return {T,n:a.length,ownNegative:a.filter(x=>x.ownGain<0).length,marginNegative:a.filter(x=>x.marginGain<0).length};})};
}
console.log(JSON.stringify(deadline(),null,2));
