// One-stage pure joint deviations, with the selected continuation and third party policy fixed.
// No assertion of coalitional equilibrium or real-world probability.
const tol=1e-10;
export function hunterJoint(actions,payoffs,p,runner,u){
 const h=[0,1,2].filter(j=>j!==runner),witnesses=[];
 for(let a=0;a<p[h[0]].length;a++)for(let b=0;b<p[h[1]].length;b++){
  const v=[0,0,0];let mass=0;
  actions.forEach((x,k)=>{if(x[h[0]]!==a||x[h[1]]!==b)return;const w=p[runner][x[runner]];mass+=w;for(let j=0;j<3;j++)v[j]+=w*payoffs[k][j];});
  if(Math.abs(mass-1)>1e-9)throw Error("joint deviation mass");
  const delta=v.map((x,j)=>x-u[j]);
  if(h.every(j=>delta[j]>=-tol)&&h.some(j=>delta[j]>tol))witnesses.push({actions:[a,b],delta,strict:h.every(j=>delta[j]>tol)});
 }
 return {weak:witnesses.length>0,strict:witnesses.some(x=>x.strict),witness:witnesses.find(x=>x.strict)??witnesses[0]??null};
}
export function jointConsent(q,branches){
 const b=Number(q.established),v=branches[1-b].u,delta=v.map((x,j)=>x-q.utility[j]),h=q.hunters;
 return {weak:h.every(j=>delta[j]>=-tol)&&h.some(j=>delta[j]>tol),strict:h.every(j=>delta[j]>tol),delta};
}
