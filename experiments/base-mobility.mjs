// Unadopted static comparisons only. Reproduce with pinned data directory.
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
const directory=process.argv[2];
if(!directory)throw Error("Pass the data/keihan-3way directory at the pinned baseline commit");
const read=name=>JSON.parse(readFileSync(resolve(directory,name),"utf8"));
const config=JSON.parse(readFileSync(new URL("./base-mobility-candidates.json",import.meta.url),"utf8"));
function evaluate(stations,rail,walk,config){
 const need=(ok,msg)=>{if(!ok)throw Error(msg);};
 const ids=stations.map(s=>s.id),index=new Map(ids.map((s,i)=>[s,i])),n=ids.length;
 const pair=(a,b)=>JSON.stringify([a,b].sort());
 need(index.size===n&&n>1,"invalid station set");
 const valid=e=>index.has(e.fromStationId)&&index.has(e.toStationId)&&e.fromStationId!==e.toStationId&&Number.isSafeInteger(e.travelMinutes??e.walkMinutes)&&(e.travelMinutes??e.walkMinutes)>0;
 need([...rail,...walk,...config.walkCandidates].every(valid),"invalid edge");
 const groups=new Map();
 for(const g of config.railGroups){
  need(!groups.has(g.id),"duplicate group");
  const edges=[];
  for(let i=1;i<g.stops.length;i++){
   const a=g.stops[i-1],b=g.stops[i];
   const matches=rail.filter(e=>e.company===g.company&&e.line===g.line&&e.grade===g.grade&&(e.serviceId??null)===g.serviceId&&pair(e.fromStationId,e.toStationId)===pair(a,b));
   need(matches.length===1,`missing/ambiguous group edge ${g.id}: ${a} ${b}`);edges.push(matches[0]);
  }
  groups.set(g.id,edges);
 }
 const wc=new Map(config.walkCandidates.map(e=>[e.id,e]));
 need(wc.size===config.walkCandidates.length,"duplicate walk candidate");
 const rad=x=>x*Math.PI/180;
 const dist=(a,b)=>{const h=Math.sin(rad(b.lat-a.lat)/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lng-a.lng)/2)**2;return 6371000*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));};
 const walkChecks=config.walkCandidates.map(e=>{const distance=dist(stations[index.get(e.fromStationId)],stations[index.get(e.toStationId)]);need(e.distanceMeters>=distance,"candidate below coordinate lower bound");need(!walk.some(w=>pair(w.fromStationId,w.toStationId)===pair(e.fromStationId,e.toStationId)),"candidate already exists");return {id:e.id,greatCircleMeters:Math.round(distance),sourceDistanceMeters:e.sourceDistanceMeters,modelDistanceMeters:e.distanceMeters};});
 function matrix(edges){
  const d=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>i===j?0:Infinity));
  for(const e of edges){const a=index.get(e.fromStationId),b=index.get(e.toStationId),t=e.travelMinutes??e.walkMinutes;d[a][b]=d[b][a]=Math.min(d[a][b],t);}
  for(let k=0;k<n;k++)for(let i=0;i<n;i++)for(let j=0;j<n;j++)d[i][j]=Math.min(d[i][j],d[i][k]+d[k][j]);
  return d;
 }
 function topology(edges){
  const adj=ids.map(()=>new Set());
  for(const e of edges){const a=index.get(e.fromStationId),b=index.get(e.toStationId);adj[a].add(b);adj[b].add(a);}
  const seen=new Set(),components=[];for(let i=0;i<n;i++){if(seen.has(i))continue;const group=[],q=[i];while(q.length){const v=q.pop();if(seen.has(v))continue;seen.add(v);group.push(ids[v]);q.push(...adj[v]);}components.push(group.sort());}
  components.sort((a,b)=>b.length-a.length||a[0].localeCompare(b[0]));
  let time=0;const disc=Array(n).fill(-1),low=Array(n).fill(-1),art=new Set(),bridges=[];
  function dfs(u,parent){disc[u]=low[u]=time++;let children=0;for(const v of adj[u]){if(disc[v]<0){children++;dfs(v,u);low[u]=Math.min(low[u],low[v]);if(parent!==-1&&low[v]>=disc[u])art.add(ids[u]);if(low[v]>disc[u])bridges.push([ids[u],ids[v]].sort());}else if(v!==parent)low[u]=Math.min(low[u],disc[v]);}if(parent===-1&&children>1)art.add(ids[u]);}
  for(let i=0;i<n;i++)if(disc[i]<0)dfs(i,-1);
  return {components:components.map(x=>x.length),isolated:components.filter(x=>x.length===1).flat(),articulation:[...art].sort(),bridges:bridges.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))};
 }
 const total=n*(n-1)/2;
 const all=matrix([...rail,...walk]);
 function measures(re,we,ref){
  const edges=[...re,...we],d=matrix(edges),vals=[],ratios=[];
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(Number.isFinite(d[i][j])){vals.push(d[i][j]);need(Number.isFinite(ref[i][j])&&ref[i][j]>0,"invalid control distance");ratios.push(d[i][j]/ref[i][j]);}
  vals.sort((a,b)=>a-b);ratios.sort((a,b)=>a-b);
  const q=(arr,p)=>arr[Math.ceil(arr.length*p)-1]??null;
  const route=(a,b)=>{const t=d[index.get(a)][index.get(b)];return Number.isFinite(t)?t:null;};
  return {rail:re.length,walk:we.length,totalPairs:total,reachablePairs:vals.length,within:Object.fromEntries(config.deadlineMinutes.map(t=>[t,vals.filter(x=>x<=t).length])),median:q(vals,.5),p90:q(vals,.9),max:vals.at(-1)??null,p90DetourRatio:ratios.length?Number(q(ratios,.9).toFixed(3)):null,...topology(edges),routes:{jrTakatsukiKyoto:route("jr_takatsuki","jr_kyoto"),hkTakatsukiKawaramachi:route("hk_takatsukishi","hk_kyoto_kawaramachi"),yodoyabashiKitahama:route("kh_yodoyabashi","kh_kitahama"),kitahamaTemmabashi:route("kh_kitahama","kh_temmabashi")}};
 }
 const local=rail.filter(e=>e.grade==="local"),rows={};
 for(const name of config.comparisonCases){
  const full=name.startsWith("ALL"),withWalk=name.includes("Y")||name.includes("T");
  const re=full?rail:[...new Set([...local,...[...groups].filter(([id])=>name.includes(id)).flatMap(([,edges])=>edges)])];
  const extra=[...wc].filter(([id])=>name.includes(id)).map(([,e])=>e);
  const ref=withWalk?matrix([...rail,...walk,...extra]):all;
  rows[name]=measures(re,[...walk,...extra],ref);
  if(extra.length){const slow=extra.map(e=>({...e,walkMinutes:e.slowMinutes}));rows[name].slowWalk=measures(re,[...walk,...slow],matrix([...rail,...walk,...slow]));}
 }
 need(rows.ALL.reachablePairs===total,"all disconnected");
 for(const [a,b] of [["L","R"],["L","H"],["R","RH"],["H","RH"],["RH","RHK"],["RH","RHY"],["RH","RHT"],["RHY","RHYT"],["RHT","RHYT"],["RHK","RHKYT"]]){
  need(rows[b].reachablePairs>=rows[a].reachablePairs,"reachability not monotone");
  for(const t of config.deadlineMinutes)need(rows[b].within[t]>=rows[a].within[t],"deadline count not monotone");
 }
 for(const r of Object.values(rows))if(r.slowWalk){need(r.slowWalk.reachablePairs===r.reachablePairs,"slow walk changes reachability");for(const t of config.deadlineMinutes)need(r.slowWalk.within[t]<=r.within[t],"slow walk improves deadline");}
 return {baselineCommit:config.baselineCommit,groupSizes:Object.fromEntries([...groups].map(([k,v])=>[k,v.length])),walkChecks,rows};
}
console.log(JSON.stringify(evaluate(read("stations.json"),read("rail-edges.json"),read("walk-edges.json"),config),null,2));
