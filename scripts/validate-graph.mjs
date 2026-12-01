// Structural checks for the current undirected, linear service projection.
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function validateGraph({stations, railEdges, walkEdges}) {
  const lines = {
    jr: ["jr_kyoto","jr_loop_north","jr_osaka_east","jr_sagano","jr_nara"],
    hankyu: ["hk_kyoto","hk_arashiyama","hk_senri"],
    keihan: ["kh_main","kh_oto","kh_uji"]
  };
  const prefixes = {jr:"jr_",hankyu:"hk_",keihan:"kh_"};
  const grades = ["local","semi_express","rapid","express","special_rapid","rapid_express"];
  const fail = (where, message) => { throw new Error(`${where}: ${message}`); };
  const require = (ok, where, message) => { if (!ok) fail(where,message); };
  const nonblank = v => typeof v === "string" && v.trim().length > 0;
  const positiveInt = v => Number.isSafeInteger(v) && v > 0;
  const isCompany = v => typeof v === "string" && Object.hasOwn(lines,v);
  const fields = (record, required, optional, where) => {
    require(record !== null && typeof record === "object" && !Array.isArray(record),where,"expected object");
    for (const k of required) require(Object.hasOwn(record,k),where,`missing ${k}`);
    for (const k of Object.keys(record)) require(required.includes(k) || optional.includes(k),where,`unknown field ${k}`);
  };
  const list = (value, where) => require(Array.isArray(value),where,"expected array");
  list(stations,"stations"); list(railEdges,"rail-edges"); list(walkEdges,"walk-edges");
  require(stations.length > 0,"stations","empty station list");
  const byId = new Map();
  const all = new Map();
  const servedLines = new Map();
  stations.forEach((s,i) => {
    const where = `stations[${i}]`;
    fields(s,["id","name","company","lines","lat","lng"],[],where);
    require(isCompany(s.company),where,"invalid company");
    require(nonblank(s.id) && s.id.startsWith(prefixes[s.company]) && /^[a-z0-9_]+$/.test(s.id) && s.id.length > prefixes[s.company].length,where,"invalid station id");
    require(!byId.has(s.id),where,`duplicate station id ${s.id}`);
    require(nonblank(s.name),where,"invalid name");
    require(Array.isArray(s.lines) && s.lines.length > 0 && s.lines.every(l=>lines[s.company].includes(l)),where,"invalid station lines");
    require(new Set(s.lines).size === s.lines.length,where,"duplicate station lines");
    require(Number.isFinite(s.lat) && Math.abs(s.lat)<=90 && Number.isFinite(s.lng) && Math.abs(s.lng)<=180,where,"invalid coordinates");
    byId.set(s.id,s); all.set(s.id,new Set()); servedLines.set(s.id,new Set());
  });
  const endpoints = (e,where) => {
    require(byId.has(e.fromStationId) && byId.has(e.toStationId),where,"unknown endpoint");
    require(e.fromStationId !== e.toStationId,where,"self-loop");
    return [e.fromStationId,e.toStationId].sort();
  };
  const join = (adj,a,b) => {
    if (!adj.has(a)) adj.set(a,new Set());
    if (!adj.has(b)) adj.set(b,new Set());
    adj.get(a).add(b); adj.get(b).add(a);
  };
  const connected = adj => {
    if (adj.size === 0) return false;
    const stack = [adj.keys().next().value], seen = new Set(stack);
    while (stack.length) for (const n of adj.get(stack.pop())) {
      if (!seen.has(n)) { seen.add(n); stack.push(n); }
    }
    return seen.size === adj.size;
  };
  require(railEdges.length > 0,"rail-edges","empty rail edge list");
  const services = new Map(), railSeen = new Set(), walkSeen = new Set();
  const serviceIdModes = new Map();
  railEdges.forEach((e,i) => {
    const where = `rail-edges[${i}]`;
    fields(e,["fromStationId","toStationId","company","line","grade","travelMinutes","headwayMinutes"],["serviceId"],where);
    const [a,b] = endpoints(e,where);
    require(isCompany(e.company) && lines[e.company].includes(e.line),where,"invalid company/line");
    require(grades.includes(e.grade),where,"invalid grade");
    for (const id of [a,b]) {
      const s = byId.get(id);
      require(s.company === e.company && s.lines.includes(e.line),where,`station company/line mismatch: ${id}`);
      servedLines.get(id).add(e.line);
    }
    require(positiveInt(e.travelMinutes) && positiveInt(e.headwayMinutes),where,"travelMinutes/headwayMinutes must be positive integers");
    const explicit = Object.hasOwn(e,"serviceId");
    require(!explicit || (typeof e.serviceId === "string" && /^[a-z0-9_]+$/.test(e.serviceId)),where,"invalid serviceId");
    // Namespace explicit IDs separately from fallback tuples; main/oto share a fallback.
    const line = e.company === "keihan" && ["kh_main","kh_oto"].includes(e.line) ? "kh_main_oto" : e.line;
    const group = JSON.stringify([e.company,line,e.grade]);
    require(!serviceIdModes.has(group) || serviceIdModes.get(group) === explicit,where,`mixed explicit and fallback service IDs in ${group}`);
    serviceIdModes.set(group,explicit);
    const key = JSON.stringify(explicit ? ["explicit",e.serviceId] : ["fallback",e.company,line,e.grade]);
    const edgeKey = JSON.stringify([key,a,b]);
    require(!railSeen.has(edgeKey),where,`duplicate undirected rail edge ${a} -- ${b} (${key})`);
    railSeen.add(edgeKey);
    if (!services.has(key)) services.set(key,{adj:new Map(),count:0,company:e.company,grade:e.grade});
    const service = services.get(key);
    require(service.company === e.company && service.grade === e.grade,where,`inconsistent company/grade for service ${key}`);
    service.count++; join(service.adj,a,b); join(all,a,b);
  });
  for (const [key,{adj,count}] of services) {
    const where = `service ${key}`;
    require(connected(adj),where,"disconnected service");
    const degrees = [...adj.values()].map(neighbors=>neighbors.size);
    require(degrees.every(d=>d<=2),where,"branching service (degree > 2)");
    require(count === adj.size-1,where,"cycle/non-path service (edge count != vertex count - 1)");
    require(degrees.filter(d=>d===1).length===2,where,"service must have two endpoints");
  }
  for (const s of stations) for (const line of s.lines) {
    require(servedLines.get(s.id).has(line),`station ${s.id}`,`no rail edge for declared line ${line}`);
  }
  const greatCircle = (a,b) => {
    const rad = d => d*Math.PI/180;
    const h = Math.sin(rad(b.lat-a.lat)/2)**2 + Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lng-a.lng)/2)**2;
    return 6371000*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
  };
  walkEdges.forEach((e,i) => {
    const where = `walk-edges[${i}]`;
    fields(e,["fromStationId","toStationId","distanceMeters","walkMinutes"],["note"],where);
    const [a,b] = endpoints(e,where);
    const key = JSON.stringify([a,b]);
    require(!walkSeen.has(key),where,`duplicate undirected walk edge ${a} -- ${b}`);
    walkSeen.add(key);
    require(positiveInt(e.distanceMeters) && positiveInt(e.walkMinutes),where,"distanceMeters/walkMinutes must be positive integers");
    require(!Object.hasOwn(e,"note") || nonblank(e.note),where,"note must be a nonblank string");
    const distance = greatCircle(byId.get(a),byId.get(b));
    require(distance <= e.distanceMeters,where,`distanceMeters ${e.distanceMeters} < great-circle distance ${distance.toFixed(3)} m`);
    const speed = e.distanceMeters/e.walkMinutes;
    require((speed >= 50 && speed <= 100) || nonblank(e.note),where,`walk speed ${speed.toFixed(2)} m/min outside 50..100 without note`);
    join(all,a,b);
  });
  require(connected(all),"whole graph","disconnected stations");
  return {stations:stations.length,railEdges:railEdges.length,walkEdges:walkEdges.length,services:services.size};
}

export function loadGraph(directory = new URL("../data/keihan-3way/", import.meta.url)) {
  const read = name => {
    try {
      return JSON.parse(readFileSync(new URL(name, directory), "utf8"));
    } catch (error) {
      throw new Error(`${name}: ${error.message}`, {cause:error});
    }
  };
  return {stations:read("stations.json"),railEdges:read("rail-edges.json"),walkEdges:read("walk-edges.json")};
}

// Compare canonical paths: Node may resolve the module URL through a symlink.
function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch (error) {
    // A non-file argv[1] can occur when imported by an eval/embedded caller.
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return false;
    throw error;
  }
}

if (isMainModule()) {
  try {
    console.log("Graph valid:", validateGraph(loadGraph()));
  } catch (error) {
    console.error("Graph validation failed:", error.message);
    process.exitCode = 1;
  }
}
