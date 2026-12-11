import {runRailFourCondition} from './rail-four-condition.mjs';
import {proposeVerifiedVisit} from '../phase5-missions/verified-m2-pipeline.mjs';
import {selectScoredFixture} from '../phase5-missions/m2-selector.mjs';
import {pathToFileURL} from 'node:url';
export const weights=[{id:'balanced',values:[1,1,1]},{id:'difficulty',values:[4,1,1]},{id:'fairness',values:[1,4,1]},{id:'movement',values:[1,1,4]},{id:'movement-only',values:[0,0,1]}];
export function runRailWeightSensitivity(){
 const r=runRailFourCondition(),settings=r.settings,cfg=settings.researchLoop,slots=r.rows.find(x=>x.id==='dynamic-baseline').trials.flatMap(t=>t.match.result.boardInnings.map(i=>({i,seed:t.match.scenario.seed})));
 const targets=[250,500,750],seeds=Array.from({length:8},(_,i)=>Math.imul(i+1,0x9e3779b9)>>>0);
 const rows=[],catalogues=[];
 for(const targetDifficulty of targets){
   const cats=slots.map(({i,seed})=>{
     const at=i.start+cfg.issueOffset;
     const x=proposeVerifiedVisit({board:settings.board,start:i.start,at,deadline:i.start+cfg.deadlineOffset,cap:i.start+settings.clock.T,slot:0,seed:0,method:'M2a',weights:[1,1,1],targetDifficulty,initialStations:cfg.initialStations,inningId:i.inning,runner:i.runner,regions:settings.regionConfig.regions,frames:i.regionNotices.filter(f=>f.slot<=at).map(frame=>({inningId:i.inning,frame})),pois:[],templates:cfg.templates,strictInterior:true,includeDiagnostics:true});
     return {key:JSON.stringify([seed,i.inning]),status:x.internalStatus,candidates:x.diagnostics?.scored??[]};
   });
   catalogues.push({targetDifficulty,cats});
   for(const w of weights)for(const method of ['M1','M2a','M2b','M2c']){
     const draws=cats.flatMap(cat=>seeds.map(seed=>{
       const d=selectScoredFixture({candidates:cat.candidates,weights:w.values,method,seed});
       return {key:cat.key,seed,...d,scores:cat.candidates.find(c=>c.id===d.selectedId)?.scores??null};
     }));
     const selected=draws.filter(d=>d.scores!==null);
     rows.push({targetDifficulty,weightId:w.id,method,draws,selected:selected.length,distinct:new Set(selected.map(d=>d.selectedId)).size,
       mean:selected.length?[0,1,2].map(j=>selected.reduce((s,d)=>s+d.scores[j],0)/selected.length):null});
   }
 }
 return {schema:'phase5-rail-weight-v1',seeds,catalogues,rows};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runRailWeightSensitivity(),null,2));
