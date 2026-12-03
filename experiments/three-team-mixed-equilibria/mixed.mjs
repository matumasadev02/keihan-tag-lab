export function inspect(payoffs,acts,p){
 if(!Array.isArray(p)||p.length!==3||p.some(a=>!Array.isArray(a)||!a.length))throw Error("invalid probability dimensions");
 const n=p.map(x=>x.length),q=n.map(k=>Array(k).fill(0));
 if(p.length!==3||p.some(a=>a.some(v=>!Number.isFinite(v)||v<0)||Math.abs(a.reduce((s,v)=>s+v,0)-1)>1e-10))throw Error("invalid probabilities");
 if(payoffs.length!==acts.length||payoffs.some(u=>u.length!==3||u.some(v=>!Number.isFinite(v)))||acts.some(a=>a.length!==3||a.some((v,i)=>!Number.isInteger(v)||v<0||v>=n[i])))throw Error("invalid game");
 for(let m=0;m<acts.length;m++)for(let i=0;i<3;i++){let w=1;for(let j=0;j<3;j++)if(j!==i)w*=p[j][acts[m][j]];q[i][acts[m][i]]+=w*payoffs[m][i];}
 const utility=q.map((a,i)=>a.reduce((s,v,k)=>s+v*p[i][k],0)),regret=q.map((a,i)=>Math.max(0,Math.max(...a)-utility[i]));
 return {utility,regret,maxRegret:Math.max(...regret),actionValues:q};
}

export function linear(A,b){
 const n=b.length,M=A.map((r,i)=>[...r,b[i]]);
 for(let j=0;j<n;j++){let k=j;for(let i=j+1;i<n;i++)if(Math.abs(M[i][j])>Math.abs(M[k][j]))k=i;if(Math.abs(M[k][j])<1e-14)return null;[M[k],M[j]]=[M[j],M[k]];const d=M[j][j];for(let l=j;l<=n;l++)M[j][l]/=d;for(let i=0;i<n;i++)if(i!==j){const f=M[i][j];for(let l=j;l<=n;l++)M[i][l]-=f*M[j][l];}}
 return M.map(r=>r[n]);
}

export function mixed(payoffs,acts,{tol=1e-10,selection="pursue",runner=0}={}){
 const sizes=[0,1,2].map(i=>Math.max(...acts.map(a=>a[i]))+1);
 const supports=sizes.map(n=>Array.from({length:(1<<n)-1},(_,k)=>Array.from({length:n},(_,i)=>i).filter(i=>(k+1)&(1<<i))));
 const candidates=[];
 const add=p=>{const e=inspect(payoffs,acts,p);if(Number.isFinite(e.maxRegret)&&e.maxRegret<=tol&& !candidates.some(x=>x.p.every((a,i)=>a.every((v,k)=>Math.abs(v-p[i][k])<1e-8))))candidates.push({p,...e});};
 for(const a of supports[0])for(const b of supports[1])for(const c of supports[2]){
  const s=[a,b,c],vars=s.flatMap((v,i)=>v.slice(1).map(k=>[i,k])),n=vars.length;if(n===0)continue;
  const unpack=x=>{const p=sizes.map(k=>Array(k).fill(0));for(let i=0;i<3;i++)p[i][s[i][0]]=1;vars.forEach(([i,k],j)=>{p[i][k]=x[j];p[i][s[i][0]]-=x[j];});return p;};
  const f=x=>{const p=unpack(x),q=sizes.map(k=>Array(k).fill(0));for(let m=0;m<acts.length;m++)for(let i=0;i<3;i++){let w=1;for(let j=0;j<3;j++)if(i!==j)w*=p[j][acts[m][j]];q[i][acts[m][i]]+=w*payoffs[m][i];}return vars.map(([i,k])=>q[i][k]-q[i][s[i][0]]);};
  const norm=x=>Math.max(...x.map(Math.abs));
  for(let seed=0;seed<9;seed++){
   const weights=s.map((v,i)=>v.map((_,j)=>seed===0?1:1+((seed*13+i*7+j*11+j*seed*3)%17)));
   let x=vars.map(([i,k])=>weights[i][s[i].indexOf(k)]/weights[i].reduce((a,b)=>a+b,0));
   for(let it=0;it<40;it++){
    const y=f(x);if(norm(y)<1e-13){const p=unpack(x);if(p.every((v,i)=>s[i].every(k=>v[k]>1e-9)&&v.every(q=>q>=0&&q<=1)))add(p);break;}
    // Each variable enters multilinearly: unit increment yields its exact derivative up to floating arithmetic.
    const columns=x.map((_,j)=>{const z=[...x];z[j]+=1;return f(z).map((v,k)=>v-y[k]);});
    const step=linear(y.map((_,i)=>columns.map(c=>c[i])),y.map(v=>-v));if(!step)break;
    let moved=false;for(let l=0;l<12;l++){const z=x.map((v,k)=>v+step[k]/2**l);if(norm(f(z))<norm(y)){x=z;moved=true;break;}}if(!moved)break;
   }
  }
 }
 if(!candidates.length)throw Error("no verified mixed candidate");
 const intensity=x=>x.p.reduce((s,p,i)=>s+(i===runner?0:p.reduce((a,v,k)=>a+v*k,0)),0);
 return {chosen:candidates.reduce((a,b)=>selection==="pursue"?intensity(b)>intensity(a)+1e-12?b:a:intensity(b)<intensity(a)-1e-12?b:a),candidateCount:candidates.length};
}
