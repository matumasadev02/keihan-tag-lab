// Independent periodic route audit; no real timetable or game outcome claim.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const expected={
  "stations": "3ea50316c987e6c33746fc77c18bd094747fb7d9",
  "rail-edges": "efb6d6465d26d7877e9524a57683ff75072cc0c2",
  "walk-edges": "8eb32b9a39f2e6f812efb4a2afefd2d4987bb393",
  "hankyu-service-patterns": "7fe17fbc05a1968a7877ef71472e71c02483640f"
};
const read=name=>{const bytes=readFileSync(new URL('../../data/keihan-3way/'+name+'.json',import.meta.url));const sha=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');if(sha!==expected[name])throw Error('input blob mismatch: '+name);return JSON.parse(bytes);};
function compare(stations,rail,walk,manifest){
 const H=23400,seed=20261202,D=20,starts=[3600,3900,4200,4500,4800],buffers={initial:0,walk:120,samePlatform:60,differentPlatform:180};
 const ids=stations.map(s=>s.id).sort(),cmp=(a,b)=>a<b?-1:a>b?1:0,idx=new Map(ids.map((s,i)=>[s,i]));
 const pair=(a,b)=>JSON.stringify([a,b].sort(cmp)),target=new Set(["hk_local_umeda_takatsuki","hk_local_tengachaya_takatsuki"]),links=new Set([pair("hk_awaji","hk_minami_ibaraki"),pair("hk_minami_ibaraki","hk_ibarakishi"),pair("hk_ibarakishi","hk_takatsukishi")]);
 const affected=e=>target.has(e.serviceId)&&links.has(pair(e.fromStationId,e.toStationId));
 if(ids.length!==59||idx.size!==59||rail.filter(affected).length!==6)throw Error("input mismatch");
 const groups=new Map();for(const e of rail){const k=JSON.stringify(e.serviceId!==undefined?["explicit",e.serviceId]:["fallback",e.company,e.company==="keihan"&&["kh_main","kh_oto"].includes(e.line)?"kh_main_oto":e.line,e.grade]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e);}
 const dirs=[];
 for(const [key,edges] of [...groups].sort(([a],[b])=>cmp(a,b))){
  const first=edges[0],headway=first.headwayMinutes*60,adj=new Map(),map=new Map();
  for(const e of edges){if(e.headwayMinutes!==first.headwayMinutes)throw Error("headway mismatch");map.set(pair(e.fromStationId,e.toStationId),e);for(const [a,b] of [[e.fromStationId,e.toStationId],[e.toStationId,e.fromStationId]]){if(!adj.has(a))adj.set(a,[]);adj.get(a).push(b);}}
  const ends=[...adj].filter(([,v])=>v.length===1).map(([a])=>a).sort(cmp);if(ends.length!==2||[...adj.values()].some(v=>v.length>2))throw Error("not path");
  const order=[ends[0]];while(order.length<adj.size){const next=adj.get(order.at(-1)).find(x=>x!==order.at(-2));if(!next||order.includes(next))throw Error("bad path");order.push(next);}
  const p=manifest.patterns.find(x=>x.serviceId===first.serviceId),variants=p?p.directions.map(x=>[x.directionId,x.boardStops]):[["forward",order],["reverse",order.slice().reverse()]];
  if(p&&JSON.stringify(p.projectedTravelMinutes)!==JSON.stringify(p.directions.find(x=>x.directionId==="outbound").boardStops.slice(1).map((s,i)=>map.get(pair(p.directions.find(x=>x.directionId==="outbound").boardStops[i],s)).travelMinutes)))throw Error("manifest mismatch");
  for(const [direction,stops] of variants){
   if(stops.length!==order.length||stops.some(s=>!adj.has(s)))throw Error("bad projection");
   const dk=JSON.stringify([key,direction]);let x=(2166136261^seed)>>>0;for(let i=0;i<dk.length;i++)x=Math.imul(x^dk.charCodeAt(i),16777619)>>>0;
   const segments=stops.slice(1).map((s,i)=>map.get(pair(stops[i],s)));if(segments.some(e=>!e))throw Error("invalid segments");
   dirs.push({key:dk,headway,phase:x%headway,grade:first.grade,stops:stops.map(s=>idx.get(s)),segments});
  }
 }
 dirs.sort((a,b)=>cmp(a.key,b.key));if(dirs.length!==42)throw Error("directions mismatch");
 const walks=ids.map(()=>[]);for(const e of walk){const a=idx.get(e.fromStationId),b=idx.get(e.toStationId),w=e.walkMinutes*60;walks[a].push([b,w]);walks[b].push([a,w]);}
 function build(extra,localOnly){
  const board=ids.map(()=>[]),templates=[];
  for(let k=0;k<dirs.length;k++){
   const d=dirs[k];if(localOnly&&d.grade!=="local")continue;
   let offset=0;const arr=[0],dep=[0];
   for(let j=0;j<d.segments.length;j++){offset+=(d.segments[j].travelMinutes+(affected(d.segments[j])?extra:0))*60;dep.push(offset);arr.push(offset-(j===d.segments.length-1?0:D));}
   for(let i=0;i<d.stops.length-1;i++)board[d.stops[i]].push({k,d,i,arr,dep});
   templates.push({k,phase:d.phase,headway:d.headway,arr,dep});
  }
  return {board,templates};
 }
 function search(origin,start,board){
  // States: initial context (0), walk context (1), last direction platform (2+k).
  // Earliest label for each station/context dominates later labels. Each periodic
  // direction has identical offsets for all its trips, so board earliest feasible
  // train and relax every later alighting stop directly (no reboarding buffer on same train).
  const C=dirs.length+2,dist=new Float64Array(ids.length*C).fill(Infinity),best=new Float64Array(ids.length).fill(Infinity),heap=[];
  function add(s,c,t){if(t>H)return;const key=s*C+c;if(t>=dist[key])return;dist[key]=t;if(t<best[s])best[s]=t;let i=heap.length;heap.push([t,key]);while(i){const p=(i-1)>>1;if(heap[p][0]<=t)break;heap[i]=heap[p];i=p;}heap[i]=[t,key];}
  function pop(){const h=heap[0],x=heap.pop();if(heap.length){let i=0;while(2*i+1<heap.length){let j=2*i+1;if(j+1<heap.length&&heap[j+1][0]<heap[j][0])j++;if(heap[j][0]>=x[0])break;heap[i]=heap[j];i=j;}heap[i]=x;}return h;}
  add(origin,0,start);
  while(heap.length){const [t,key]=pop();if(dist[key]!==t)continue;const s=Math.floor(key/C),c=key%C;
   for(const [b,w] of walks[s])add(b,1,t+w);
   for(const {k,d,i,arr,dep} of board[s]){
    const buffer=c===0?buffers.initial:c===1?buffers.walk:c===k+2?buffers.samePlatform:buffers.differentPlatform;
    const n=Math.max(0,Math.ceil((t+buffer-d.phase-dep[i])/d.headway)),originDep=d.phase+n*d.headway;
    if(originDep+dep[i]>H)continue;
    for(let j=i+1;j<d.stops.length;j++){const at=originDep+arr[j];if(at>H)break;add(d.stops[j],k+2,at);}
   }
  }
  return best;
 }
 const out=[];
 for(const localOnly of [false,true]){
  const base=build(0,localOnly),baseResults=starts.flatMap(t=>ids.map((_,i)=>search(i,t,base.board)));
  for(const extra of [0,2,4,6]){
   const model=build(extra,localOnly);if(model.templates.length!==base.templates.length)throw Error("template count");
   for(let k=0;k<model.templates.length;k++){const a=base.templates[k],b=model.templates[k],direction=dirs[a.k];if(a.k!==b.k||a.phase!==b.phase||a.headway!==b.headway||a.dep.length!==b.dep.length||b.dep.at(-1)-a.dep.at(-1)!==direction.segments.filter(affected).length*extra*60)throw Error("template invariant");if(!direction.segments.some(affected)&&JSON.stringify(a)!==JSON.stringify(b))throw Error("unaffected direction changed");}
   const results=extra===0?baseResults:starts.flatMap(t=>ids.map((_,i)=>search(i,t,model.board)));
   let common=0,unreachableBoth=0,lost=0,gained=0,increased=0,decreased=0,same=0,sum=0,max=0,min=0,elapsed=[];const examples={};
   for(let i=0;i<results.length;i++)for(let j=0;j<ids.length;j++){if(i%ids.length===j)continue;const a=baseResults[i][j],b=results[i][j];if(Number.isFinite(b))elapsed.push(b-starts[Math.floor(i/ids.length)]);if(!Number.isFinite(a)&&!Number.isFinite(b)){unreachableBoth++;continue;}if(!Number.isFinite(a)){gained++;continue;}if(!Number.isFinite(b)){lost++;continue;}common++;const delta=b-a;sum+=delta;if(delta>0)increased++;else if(delta<0)decreased++;else same++;if(delta>max){max=delta;examples.max={from:ids[i%ids.length],to:ids[j],start:starts[Math.floor(i/ids.length)],before:a,after:b};}if(delta<min){min=delta;examples.min={from:ids[i%ids.length],to:ids[j],start:starts[Math.floor(i/ids.length)],before:a,after:b};}}
   if(common+lost+gained+unreachableBoth!==starts.length*ids.length*(ids.length-1)||common!==increased+decreased+same)throw Error("count mismatch");
   elapsed.sort((a,b)=>a-b);out.push({mode:localOnly?"local+walk":"all+walk",extra,common,unreachableBoth,lost,gained,increased,decreased,same,sum,max,min,p90:elapsed[Math.ceil(.9*elapsed.length)-1],examples});
  }
 }
 return {settings:{H,seed,D,starts,buffers,stations:ids.length,directions:dirs.length,queriesPerCondition:starts.length*ids.length*(ids.length-1)},out};
}
console.log(JSON.stringify(compare(...['stations','rail-edges','walk-edges','hankyu-service-patterns'].map(read)),null,2));
