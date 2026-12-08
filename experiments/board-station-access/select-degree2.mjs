// Candidates selected on the unmodified simple undirected board, before restriction.
export function selectDegree2Stations(graph){
 const adj=new Map(graph.stations.map(s=>[s.id,new Set()]));
 const walking=new Set();
 for(const e of [...graph.railEdges,...graph.walkEdges]){
  if(!adj.has(e.fromStationId)||!adj.has(e.toStationId))throw Error("unknown endpoint");
  adj.get(e.fromStationId).add(e.toStationId);adj.get(e.toStationId).add(e.fromStationId);
 }
 for(const w of graph.walkEdges){walking.add(w.fromStationId);walking.add(w.toStationId);}
 return [...adj].filter(([id,neighbors])=>neighbors.size===2&&!walking.has(id)).map(([id])=>id).sort();
}
