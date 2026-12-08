// Research-only synthetic comparison; no adopted parameters.
function observation(){
 // Finite abstract positions, no actual station data or pursuit protocol.
 const paths=[[0,0,0,0,0,0],[0,1,2,3,4,5],[0,1,0,1,0,1],[0,2,4,0,2,4]];
 const rows=[];const checks=[];const ck=(n,v)=>{if(!v)throw Error(n);checks.push(n);};
 for(const period of [1,2,3])for(const grain of ["point","region"])for(const delay of [0,1])for(const missing of [false,true]){
  const histories=paths.map(path=>path.map((_,t)=>{const s=t-delay;if(s<0||s%period||missing&&s===2)return null;return grain==="point"?path[s]:Math.floor(path[s]/2);}));
  const compatible=paths.map((_,i)=>histories[i].map((_,t)=>histories.filter(h=>JSON.stringify(h.slice(0,t+1))===JSON.stringify(histories[i].slice(0,t+1))).length));
  const mean=ids=>ids.reduce((sum,i)=>sum+compatible[i].reduce((a,b)=>a+b,0)/6,0)/ids.length;
  rows.push({period,grain,delay,missing,stationary:mean([0]),moving:mean([1,2,3]),mean:mean([0,1,2,3])});
 }
 ck("grid",rows.length===24);ck("bounds",rows.every(x=>x.mean>=1&&x.mean<=4));ck("coarsening",rows.filter(x=>x.grain==="region").every(x=>x.mean+1e-9>=rows.find(y=>y.period===x.period&&y.delay===x.delay&&y.missing===x.missing&&y.grain==="point").mean));ck("missing",rows.filter(x=>x.missing).every(x=>x.mean+1e-9>=rows.find(y=>y.period===x.period&&y.delay===x.delay&&!y.missing&&y.grain===x.grain).mean));ck("delay",rows.filter(x=>x.delay===1).every(x=>x.mean+1e-9>=rows.find(y=>y.period===x.period&&y.delay===0&&y.missing===x.missing&&y.grain===x.grain).mean));
 return {checks,rows,summary:rows.filter(x=>!x.delay&&!x.missing)};
}
console.log(JSON.stringify(observation(),null,2));
