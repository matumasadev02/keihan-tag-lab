import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {validateGraph} from '../../scripts/validate-graph.mjs';
import {generatePeriodicSchedule} from '../routing/periodic-schedule.mjs';
import {createRoutingEngine} from '../routing/earliest-arrival.mjs';
// A preparation adapter only. Preserve E2's public synthetic timetable
// exactly; competitive eligibility is separate from boarding rights.
export function loadBoardInput({scheduleOptions,competitionStations}){
  const hashes={};
  function load(name){
    const bytes=readFileSync(new URL('../../data/keihan-3way/'+name,import.meta.url));
    hashes[name]=createHash('sha256').update(bytes).digest('hex');
    return JSON.parse(bytes.toString('utf8'));
  }
  const graph={stations:load('stations.json'),railEdges:load('rail-edges.json'),walkEdges:load('walk-edges.json')};
  validateGraph(graph);
  const hankyu=load('hankyu-service-patterns.json');
  const {input,manifest}=generatePeriodicSchedule(graph,hankyu,scheduleOptions);
  if(!Array.isArray(competitionStations)||!competitionStations.length||
    !Array.from(competitionStations).every(x=>typeof x==='string'&&input.stations.includes(x))||
    new Set(competitionStations).size!==competitionStations.length)throw new TypeError('competition stations');
  createRoutingEngine(input);
  return {kind:'synthetic-board-input',input,manifest,sourceHashes:hashes,
    competitionStations:[...competitionStations].sort(),
    physicalScope:'partial-order-metadata-only',realTimetableVerified:false};
}
