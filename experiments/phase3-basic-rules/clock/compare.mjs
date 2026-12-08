// Research-only baseline; not adopted rules.
import * as api from '../../../engine/adjudication/adjudicate.mjs';
function clock(api){
 const rows=[];for(const teams of [2,3])for(const T of [60,100])for(const h0 of [5,10])for(const [W,V] of [[2,1],[5,3]])for(const offset of [-1,0,1]){const now=20,fixed=7,unused=3,need=teams*(T+h0+W+V),deadline=now+fixed+unused+need+offset;const R=api.remaining(now,deadline,fixed,unused);const reserve=teams===2?api.canReservePair(now,deadline,fixed,unused,T,h0,W,V):R>=need;if(reserve!==(offset>=0))throw Error("boundary");rows.push({teams,T,h0,W,V,offset,R,need,reserve});}
 function order(teams,cycles){const out=[];function rec(a){if(a.length===teams*cycles){out.push(a);return;}const used=a.slice(Math.floor(a.length/teams)*teams);for(let i=0;i<teams;i++)if(!used.includes(i)&&a.at(-1)!==i)rec([...a,i]);}rec([]);return out;}
 const checks=[];const check=(n,v)=>{if(!v)throw Error(n);checks.push(n);};check("two-pair",order(2,2).length===2);check("three-one",order(3,1).length===6);check("three-two",order(3,2).length===24);check("three-no-repeat",order(3,3).every(a=>a.every((v,i)=>i===0||v!==a[i-1])));check("equal-count",order(3,3).every(a=>[0,1,2].every(i=>a.filter(x=>x===i).length===3)));check("reserve-no-rollback",api.remaining(30,100,5,5)===60&&api.remaining(31,100,5,5)===59);return {checks,rows,schedules:[2,3].flatMap(teams=>[1,2,3].map(cycles=>({teams,cycles,count:order(teams,cycles).length})))};
}
console.log(JSON.stringify(clock(api),null,2));
