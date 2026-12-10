export function validateSeedRegistry(config){
 const tick=x=>Number.isSafeInteger(x)&&x>=0&&x<=0xffffffff;
 const keys=['development','training','evaluation','robustness'];
 const band=b=>b&&tick(b.min)&&tick(b.max)&&b.min<=b.max;
 if(!config||config.version!=='phase5-seed-registry-v1'||!band(config.legacy?.phase4Benchmark)||
    !Array.isArray(config.legacy.fixedMission)||!config.legacy.fixedMission.every(tick)||
    new Set(config.legacy.fixedMission).size!==config.legacy.fixedMission.length||
    !config.ranges||Object.keys(config.ranges).length!==keys.length||keys.some(k=>!band(config.ranges[k])))throw new TypeError('seed registry');
 const all=[config.legacy.phase4Benchmark,...keys.map(k=>config.ranges[k])];
 for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++)if(all[i].min<=all[j].max&&all[j].min<=all[i].max)throw new RangeError('overlap');
 for(const seed of config.legacy.fixedMission)if(keys.some(k=>seed>=config.ranges[k].min&&seed<=config.ranges[k].max))throw new RangeError('legacy collision');
 const f=config.fixedControl;
 if(!f||JSON.stringify(f.seeds)!==JSON.stringify(config.legacy.fixedMission)||
    !Array.isArray(f.encounters)||f.encounters.length!==f.seeds.length||
    JSON.stringify(f.teamCounts)!=='[2,3]'||JSON.stringify(f.runnerPolicies)!=='["P02","P04"]'||f.hunterPolicy!=='P01'||
    !Array.isArray(f.objectives)||f.objectives.length!==2||f.expectedMatches!==f.teamCounts.length*f.runnerPolicies.length*f.objectives.length*f.seeds.length)throw new TypeError('fixed control');
 return true;
}
export function seedFor(config,kind,index){
 validateSeedRegistry(config);
 if(!Object.hasOwn(config.ranges,kind)||!Number.isSafeInteger(index)||index<0)throw new TypeError('seed purpose/index');
 const band=config.ranges[kind];
 if(index>band.max-band.min)throw new RangeError('seed range exhausted');
 return band.min+index;
}
