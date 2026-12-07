// Research prototype: earliest-arrival alternatives after one used resource is removed.
// Not an exact k-shortest-path algorithm; no changes to E1 or authoritative rules.
import {createRoutingEngine} from "./earliest-arrival.mjs";
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function resources(route){
 const seen=new Map();
 for(const a of route.actions){
  const resource=a.kind==="board"?{type:"trip",id:a.tripId}:a.kind==="walk"?{type:"walk",id:a.linkId}:null;
  if(resource)seen.set(JSON.stringify([resource.type,resource.id]),resource);
 }
 return [...seen.values()];
}
const signature=r=>JSON.stringify(r.actions);
export function singleExclusionAlternatives(input,query,{maxExclusions=16}={}){
 if(!Number.isSafeInteger(maxExclusions)||maxExclusions<0||maxExclusions>64)throw new TypeError("invalid maxExclusions");
 if(!query||typeof query!=="object"||!Object.hasOwn(query,"origin")||Object.hasOwn(query,"start"))throw new TypeError("initial origin query required");
 // The baseline engine validates all input and query fields.
 const baseline=createRoutingEngine(input).earliestArrival(query);
 if(!baseline)return {baseline:null,alternatives:[],attempted:[],omitted:0};
 const candidates=resources(baseline),attempted=[],found=new Map();
 for(const resource of candidates.slice(0,maxExclusions)){
  const filtered={...input,trips:resource.type==="trip"?input.trips.filter(t=>t.tripId!==resource.id):input.trips,
   walks:resource.type==="walk"?input.walks.filter(w=>w.linkId!==resource.id):input.walks};
  const result=createRoutingEngine(filtered).earliestArrival(query);
  attempted.push({resource,arrivalTime:result?.arrivalTime??null});
  if(!result)continue;
  if(result.arrivalTime<baseline.arrivalTime)throw Error("exclusion improved earliest arrival");
  const key=signature(result);
  if(!found.has(key))found.set(key,{route:result,excludedBy:[],delaySeconds:result.arrivalTime-baseline.arrivalTime});
  found.get(key).excludedBy.push(resource);
 }
 return {baseline,alternatives:[...found.values()].sort((a,b)=>a.route.arrivalTime-b.route.arrivalTime||cmp(signature(a.route),signature(b.route))),attempted,omitted:candidates.length-attempted.length};
}
