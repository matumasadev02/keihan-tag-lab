// N02 station LineString comparison helper; no coordinate mutation or automatic identity matching.
const R=6371000,rad=x=>x*Math.PI/180,deg=x=>x*180/Math.PI;
const point=p=>Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
export function distanceMeters(a,b){
 if(!point(a)||!point(b))throw Error("invalid WGS84 lon/lat coordinate");
 const h=Math.sin(rad(b[1]-a[1])/2)**2+Math.cos(rad(a[1]))*Math.cos(rad(b[1]))*Math.sin(rad(b[0]-a[0])/2)**2;
 return 2*R*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
}
export function lineMidpoint(coords){
 if(!Array.isArray(coords)||coords.length<2||!coords.every(point))throw Error("invalid LineString");
 const lengths=coords.slice(1).map((p,i)=>distanceMeters(coords[i],p)),total=lengths.reduce((s,x)=>s+x,0);
 if(!(total>0))throw Error("zero-length geometry");
 let remaining=total/2;
 for(let i=0;i<lengths.length;i++){
  const l=lengths[i];if(l===0)continue;
  if(remaining>l){remaining-=l;continue;}
  const a=coords[i],b=coords[i+1],u=p=>[Math.cos(rad(p[1]))*Math.cos(rad(p[0])),Math.cos(rad(p[1]))*Math.sin(rad(p[0])),Math.sin(rad(p[1]))];
  const angle=l/R;
  if(Math.abs(Math.PI-angle)<1e-9)throw Error("antipodal segment");
  const f=remaining/l,v=u(a),w=u(b),s=Math.sin(angle);
  const xyz=s===0?v:v.map((x,j)=>(Math.sin((1-f)*angle)*x+Math.sin(f*angle)*w[j])/s);
  return {point:[deg(Math.atan2(xyz[1],xyz[0])),deg(Math.atan2(xyz[2],Math.hypot(xyz[0],xyz[1])))],lengthMeters:total};
 }
 throw Error("midpoint not found");
}
export function compareMappedStations(collection,stations,mapping){
 if(collection?.type!=="FeatureCollection"||!Array.isArray(collection.features)||!Array.isArray(mapping))throw Error("invalid collection or mapping");
 const ids=new Map(stations.map(s=>[s.id,s])),used=new Set(),rows=[];
 for(const entry of mapping){
  const {stationId,stationCode,name,company,line}=entry;
  if(!ids.has(stationId)||![stationCode,name,company,line].every(x=>typeof x==="string"&&x.length>0))throw Error("invalid explicit mapping");
  const key=JSON.stringify([stationId,stationCode,name,company,line]);if(used.has(key))throw Error("duplicate mapping");used.add(key);
  const matches=collection.features.filter(f=>{const p=f.properties??{};return String(p.N02_005c)===stationCode&&p.N02_005===name&&p.N02_004===company&&p.N02_003===line});
  if(!matches.length){rows.push({...entry,status:"unmatched"});continue;}
  for(const [i,f] of matches.entries()){
   if(f.geometry?.type!=="LineString")throw Error("unsupported station geometry "+stationCode);
   const m=lineMidpoint(f.geometry.coordinates),s=ids.get(stationId);
   rows.push({...entry,status:"candidate",shapeIndex:i,shapeCount:matches.length,groupCode:f.properties.N02_005g??null,point:m.point,lengthMeters:m.lengthMeters,deltaMeters:distanceMeters([s.lng,s.lat],m.point)});
  }
 }
 return rows;
}
