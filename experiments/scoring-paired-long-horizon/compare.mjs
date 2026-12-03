import {evaluate,grid} from "../scoring-interaction-confirmation/solve.mjs";
export function longGrid(B){
 if(![22,24,26].includes(B))throw Error("invalid long budget");
 return grid().filter(c=>c.method==="role50"&&c.B===21&&(B!==26||(c.p===.75&&c.a===.75))).map(c=>({...c,B}));
}
export function runLong(B,stop="paired",mode="original",tie="wait",defense=true){
 if(!["D016","paired"].includes(stop)||!["original","commonMiss","commonWait"].includes(mode)||!["wait","withdraw"].includes(tie)||typeof defense!=="boolean")throw Error("invalid long variant");
 return longGrid(B).map(c=>evaluate(c,mode,tie,defense,true,stop));
}
export function project(x,stop){
 const innings=x.stats.innings,reach=x.metrics.byRound.map(x=>x.reach),active=x.metrics.clock?.active??(x.B-2-innings-x.stats.unusedTime);
 return {p:x.p,a:x.a,B:x.B,model:x.model,kernel:x.kernel,method:x.method,stop,nearMode:x.nearMode,tie:x.tie,utilityA:x.utilityA,strict:x.metrics.matchProbability[3],gap:Math.max(...x.metrics.maxReachedGap),witness:x.metrics.witnesses.find(w=>w&&w.gap===Math.max(...x.metrics.maxReachedGap))??null,defense:x.defense.length?Math.max(...x.defense.flatMap(d=>[d.lossA,d.lossB])):null,innings,reach,thirdPairReach:reach[4]??0,fourthPairReach:reach[6]??0,active,unused:x.stats.unusedTime,oddTerminalMass:x.metrics.clock?.oddTerminalMass??null};
}
export function summarize(rows){
 if(!rows.length)throw Error("empty grid");
 const max=f=>Math.max(...rows.map(f)),mean=f=>rows.reduce((s,x)=>s+f(x),0)/rows.length;
 return {conditions:rows.length,strict:max(x=>x.strict),first:max(x=>Math.abs(x.utilityA-.5)),gap:max(x=>x.gap),defense:rows.every(x=>x.defense!==null)?max(x=>x.defense):null,maxThirdPairReach:max(x=>x.thirdPairReach),meanThirdPairReach:mean(x=>x.thirdPairReach),maxFourthPairReach:max(x=>x.fourthPairReach),meanFourthPairReach:mean(x=>x.fourthPairReach),maxInnings: max(x=>x.reach.length),meanInnings:mean(x=>x.innings),meanActive:mean(x=>x.active),meanUnused:mean(x=>x.unused),maxOddTerminalMass:rows.every(x=>x.oddTerminalMass!==null)?max(x=>x.oddTerminalMass):null};
}
