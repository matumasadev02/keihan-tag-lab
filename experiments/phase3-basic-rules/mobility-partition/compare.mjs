// Research-only synthetic boundary check, not adopted parameters or production code.
function mobility(){
 // Same atomic path and reference times, different declared itinerary partitions.
 function parts(a){const out=[];for(let mask=0;mask<2**(a.length-1);mask++){const p=[];let start=0;for(let i=0;i<a.length-1;i++)if(mask&(1<<i)){p.push(a.slice(start,i+1));start=i+1;}p.push(a.slice(start));out.push(p);}return out;}
 const fee=a=>Math.max(0,a.reduce((s,x)=>s+x,0));
 const total=p=>p.reduce((s,a)=>s+fee(a),0);
 const rows=[];for(const a of [-2,0,2])for(const b of [-2,0,2])for(const c of [-2,0,2]){
  const deltas=[a,b,c],charges=parts(deltas).map(total),whole=fee(deltas),atomic=deltas.reduce((s,x)=>s+Math.max(0,x),0);
  if(Math.min(...charges)!==whole||Math.max(...charges)!==atomic)throw Error("bounds");
  rows.push({deltas,charges,whole,atomic,spread:atomic-whole});
 }
 const checks=[];const ck=(n,v)=>{if(!v)throw Error(n);checks.push(n);};
 ck("grid",rows.length===27);ck("counterexample",total([[-2,2]])===0&&total([[-2],[2]])===2);ck("positive-only-invariant",rows.filter(x=>x.deltas.every(y=>y>=0)).every(x=>x.spread===0));ck("negative-only-invariant",rows.filter(x=>x.deltas.every(y=>y<=0)).every(x=>x.spread===0));ck("mixed-sign-difference",rows.filter(x=>x.deltas.some(y=>y>0)&&x.deltas.some(y=>y<0)).every(x=>x.spread>0));ck("atomic-partition-invariant",rows.every(x=>parts(x.deltas).every(p=>p.flat().reduce((s,y)=>s+Math.max(0,y),0)===x.atomic)));
 return {checks,rows,summary:{settings:rows.length,variable:rows.filter(x=>x.spread>0).length,maxSpread:Math.max(...rows.map(x=>x.spread))}};
}
console.log(JSON.stringify(mobility(),null,2));
