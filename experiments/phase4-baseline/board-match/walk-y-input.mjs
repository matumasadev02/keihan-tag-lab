import {loadGraph,validateGraph} from '../../../scripts/validate-graph.mjs';

export function addWalkYCandidate(baseBoard,candidate){
 if(!candidate||candidate.id!=='Y'||candidate.fromStationId!=='kh_yodoyabashi'||candidate.toStationId!=='kh_kitahama'||!Number.isSafeInteger(candidate.walkMinutes)||candidate.walkMinutes!==10||!Number.isSafeInteger(candidate.distanceMeters)||candidate.distanceMeters!==600)
  throw new TypeError('walk Y candidate');
 const graph=structuredClone(loadGraph());
 graph.walkEdges.push({fromStationId:candidate.fromStationId,toStationId:candidate.toStationId,distanceMeters:candidate.distanceMeters,walkMinutes:candidate.walkMinutes});
 validateGraph(graph);
 const walks=[
  {linkId:JSON.stringify(['walk',candidate.fromStationId,candidate.toStationId]),fromStationId:candidate.fromStationId,toStationId:candidate.toStationId,duration:candidate.walkMinutes*60},
  {linkId:JSON.stringify(['walk',candidate.toStationId,candidate.fromStationId]),fromStationId:candidate.toStationId,toStationId:candidate.fromStationId,duration:candidate.walkMinutes*60}
 ];
 const board=structuredClone(baseBoard);
 board.input.walks.push(...walks);
 board.manifest.counts.walkLinks+=walks.length;
 const added=board.input.walks.filter(w=>walks.some(y=>y.linkId===w.linkId));
 if(JSON.stringify(added)!==JSON.stringify(walks)||JSON.stringify(board.input.walks.filter(w=>!walks.some(y=>y.linkId===w.linkId)))!==JSON.stringify(baseBoard.input.walks))throw new Error('walk Y diff changed existing links');
 return {board,walks};
}
