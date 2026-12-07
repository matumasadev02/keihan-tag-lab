// Supplemental distance/provenance metadata; does not set game costs.
import {readFileSync,realpathSync,statSync} from "node:fs";
import {isAbsolute,relative,resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {loadGraph} from "./validate-graph.mjs";
export const loadDistanceProvenance=(directory=new URL("../data/keihan-3way/",import.meta.url))=>JSON.parse(readFileSync(new URL("distance-provenance.json",directory),"utf8"));
// Repository sources must be existing regular files within this checkout.
function repositorySourceExists(path){
 if(typeof path!=="string"||path.includes("\\")||path.includes("\0")||path.includes(":")||isAbsolute(path)||path.split("/").some(p=>!p||p==="."||p===".."))return false;
 const root=realpathSync(fileURLToPath(new URL("../",import.meta.url)));
 try{
  const target=realpathSync(resolve(root,path)),rel=relative(root,target);
  return rel!==""&&!isAbsolute(rel)&&rel!==".."&&!rel.startsWith(".."+sep)&&statSync(target).isFile();
 }catch(error){if(["ENOENT","ENOTDIR","ELOOP"].includes(error.code))return false;throw error;}
}

// A same-line contiguous section of one service must not reverse chainage.
// Use undirected neighbours to avoid assuming edge order or direction.
function validateServiceChainage(graph,manifest,req){
 const groups=new Map();
 for(const e of graph.railEdges){
  const key=JSON.stringify([e.company,e.line,e.grade,e.serviceId??null]);
  if(!groups.has(key))groups.set(key,{line:e.line,adj:new Map()});
  const {adj}=groups.get(key);
  for(const [a,b] of [[e.fromStationId,e.toStationId],[e.toStationId,e.fromStationId]]){
   if(!adj.has(a))adj.set(a,new Set());
   adj.get(a).add(b);
  }
 }
 for(const [key,{line,adj}] of groups){
  const chainage=manifest.lines[line]?.chainageMeters;
  for(const [station,neighbours] of adj){
   req(chainage&&Object.hasOwn(chainage,station),"missing rail chainage");
   if(neighbours.size<2)continue;
   const signs=[...neighbours].map(n=>Math.sign(chainage[n]-chainage[station]));
   req(signs.length===2&&signs.includes(-1)&&signs.includes(1),`non-monotonic service chainage ${key} at ${station}`);
  }
 }
}
export function deriveDistanceProvenance(graph,manifest){
 const req=(ok,msg)=>{if(!ok)throw Error(msg);};
 const ids=new Map(graph.stations.map(s=>[s.id,s])),lineIds=new Set(graph.stations.flatMap(s=>s.lines));
 const positive=v=>Number.isSafeInteger(v)&&v>0;
 const own=(o,k)=>Object.hasOwn(o,k);
 const source=(id)=>{req(typeof id==="string"&&own(manifest.sources,id),"unknown source "+id);return manifest.sources[id];};
 const field=(f)=>{req(f&&typeof f.status==="string"&&Array.isArray(f.sourceIds)&&f.sourceIds.length>0,"missing field provenance");for(const id of f.sourceIds)source(id);};
 req(ids.size===graph.stations.length,"duplicate station ID");
 for(const [id,s] of Object.entries(manifest.sources)){
  req(["operator","secondary","repository"].includes(s.kind),`invalid source type ${id}`);
  req(s.kind==="repository"?typeof s.path==="string"&&s.path.length>0:typeof s.url==="string"&&s.url.startsWith("https://")&&/^\d{4}-\d{2}-\d{2}$/.test(s.checkedOn),`invalid source metadata ${id}`);
  if(s.kind==="repository")req(repositorySourceExists(s.path),`missing or invalid repository source ${id}: ${s.path}`);
 }
 req(Object.keys(manifest.lines).length===lineIds.size,"line coverage mismatch");
 for(const [line,t] of Object.entries(manifest.lines)){
  req(lineIds.has(line),`unknown line ${line}`);const s=source(t.sourceId);
  req(["operator","secondary"].includes(s.kind),`non-distance source ${line}`);
  req(typeof t.origin==="string"&&t.origin.length>0&&positive(t.resolutionMeters),`invalid line metadata ${line}`);
  const stations=graph.stations.filter(s=>s.lines.includes(line)).map(s=>s.id);
  const entries=Object.entries(t.chainageMeters);
  req(entries.length===stations.length&&stations.every(id=>own(t.chainageMeters,id)),`station coverage mismatch ${line}`);
  req(entries.every(([id,v])=>ids.has(id)&&ids.get(id).lines.includes(line)&&Number.isSafeInteger(v)&&v>=0&&v%t.resolutionMeters===0),`invalid chainage ${line}`);
  req(new Set(entries.map(([,v])=>v)).size===entries.length,`duplicate chainage ${line}`);
 }
 validateServiceChainage(graph,manifest,req);
 const p=manifest.fieldProvenance;
 field(p.coordinates.default);
 field(p.railTimes.default.travelMinutes);field(p.railTimes.default.headwayMinutes);
 field(p.walk.default.distanceMeters);field(p.walk.default.walkMinutes);
 const selectors=new Set(["company","line","grade","serviceId"]);
 const pair=(a,b)=>JSON.stringify([a,b].sort());
 const railOverrideHits=p.railTimes.overrides.map(()=>0);
 for(const o of p.railTimes.overrides){
  req(Object.keys(o.match).length>0&&Object.keys(o.match).every(k=>selectors.has(k)), "invalid rail provenance selector");
  for(const k of ["travelMinutes","headwayMinutes"])if(own(o,k))field(o[k]);
 }
 const walkOverrideKeys=new Set();
 for(const o of p.walk.overrides){
  const key=pair(o.fromStationId,o.toStationId);
  req(!walkOverrideKeys.has(key),"duplicate walk provenance override");walkOverrideKeys.add(key);
  req(graph.walkEdges.some(e=>pair(e.fromStationId,e.toStationId)===key),"stale walk provenance override");
  for(const k of ["distanceMeters","walkMinutes"])if(own(o,k))field(o[k]);
 }
 const rad=x=>x*Math.PI/180;
 const chord=(a,b)=>{const h=Math.sin(rad(b.lat-a.lat)/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lng-a.lng)/2)**2;return 6371000*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));};
 const rail=graph.railEdges.map(e=>{
  const t=manifest.lines[e.line];req(t&&own(t.chainageMeters,e.fromStationId)&&own(t.chainageMeters,e.toStationId),"missing rail chainage");
  const operatingDistanceMeters=Math.abs(t.chainageMeters[e.fromStationId]-t.chainageMeters[e.toStationId]);req(positive(operatingDistanceMeters),"nonpositive operating distance");
  const straightLine=chord(ids.get(e.fromStationId),ids.get(e.toStationId));
  let provenance={...p.railTimes.default};
  for(const [i,o] of p.railTimes.overrides.entries())if(Object.entries(o.match).every(([k,v])=>(e[k]??null)===v)){railOverrideHits[i]++;const {match,...fields}=o;provenance={...provenance,...fields};}
  return {company:e.company,line:e.line,grade:e.grade,serviceId:e.serviceId??null,fromStationId:e.fromStationId,toStationId:e.toStationId,operatingDistanceMeters,coordinateDistanceMeters:Math.round(straightLine),belowCoordinateDistance:operatingDistanceMeters<straightLine,sourceId:t.sourceId,sourceKind:source(t.sourceId).kind,provenance};
 });
 req(railOverrideHits.every(n=>n>0),"stale rail provenance override");
 const walk=graph.walkEdges.map(e=>{const o=p.walk.overrides.find(o=>pair(e.fromStationId,e.toStationId)===pair(o.fromStationId,o.toStationId));const provenance={...p.walk.default};if(o)for(const k of ["distanceMeters","walkMinutes"])if(own(o,k))provenance[k]=o[k];return {fromStationId:e.fromStationId,toStationId:e.toStationId,provenance};});
 return {rail,walk,stations:graph.stations.map(s=>({id:s.id,provenance:p.coordinates.default}))};
}
function isMain(){if(!process.argv[1])return false;try{return realpathSync(fileURLToPath(import.meta.url))===realpathSync(process.argv[1]);}catch(error){if(["ENOENT","ENOTDIR"].includes(error.code))return false;throw error;}}
if(isMain())console.log(JSON.stringify(deriveDistanceProvenance(loadGraph(),loadDistanceProvenance()),null,2));
