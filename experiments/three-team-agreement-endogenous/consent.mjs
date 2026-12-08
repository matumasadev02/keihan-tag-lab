// Zero-cost bilateral consent: only yes/yes selects agreed continuation.
export function consent(independent,agreed,runner,selection,epsilon=1e-10){
 if(![0,1,2].includes(runner)||!["agree-first","disagree-first"].includes(selection)||!Number.isFinite(epsilon)||epsilon<=0)throw Error("invalid consent");
 for(const u of [independent,agreed])if(!Array.isArray(u)||u.length!==3||u.some(x=>!Number.isFinite(x)))throw Error("invalid utility");
 const hunters=[0,1,2].filter(j=>j!==runner),delta=agreed.map((x,j)=>x-independent[j]);
 const profiles=[[0,0],[0,1],[1,0],[1,1]],utility=p=>p[0]&&p[1]?agreed:independent;
 const equilibria=profiles.filter(p=>hunters.every((j,k)=>{const a=[...p];a[k]=1-a[k];return utility(a)[j]-utility(p)[j]<=epsilon;}));
 const chosen=selection==="agree-first"&&equilibria.some(p=>p[0]&&p[1])?[1,1]:[0,0];
 const u=[...utility(chosen)],regret=hunters.map((j,k)=>{const a=[...chosen];a[k]=1-a[k];return Math.max(0,utility(a)[j]-u[j]);});
 // Exact signs describe the full mixed best-response restrictions; epsilon describes verified pure choices.
 const restrictions=hunters.map(j=>delta[j]>0?"opponent-positive-implies-yes":delta[j]<0?"opponent-positive-implies-no":"indifferent");
 return {hunters,delta,equilibria,chosen,utility:u,established:Boolean(chosen[0]&&chosen[1]),weakMutual:hunters.every(j=>delta[j]>=-epsilon),strictMutual:hunters.every(j=>delta[j]>epsilon),maxRegret:Math.max(...regret),restrictions,nearBoundary:hunters.some(j=>Math.abs(delta[j])<=epsilon),mixedEnumeration:"not-enumerated"};
}
