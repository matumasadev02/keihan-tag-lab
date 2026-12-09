// Research-only fixed independent sub objective: confirmed station
// presence before the active deadline. No actual mission generation.
const atStation=p=>['station','waiting','transfer'].includes(p?.mode);
// Player decision from own slot and waiting clock only. No capture,
// verification, other team state or private scheduler status.
export function chooseP04Sub({at,cap,runner,position,slot,waitUntil,mainSampleAt}){
  if(![at,cap,waitUntil,mainSampleAt].every(x=>Number.isSafeInteger(x)&&x>=0)||at>=cap||
    typeof runner!=='string'||!runner)throw new TypeError('sub policy view');
  const live=slot&&slot.deadline>at?slot:null;
  if(!live){
    if(at<mainSampleAt||at<waitUntil||at+4>=cap||!atStation(position))return null;
    return {kind:'request',generation:'auto-'+at,actor:runner};
  }
  if(live.phase==='presented'&&live.phaseAt<at)
    return {kind:atStation(position)?'accept':'reject',generation:live.generation,actor:runner};
  return null;
}
// Separate scheduler-side fixed offer and classified evidence. The
// player policy cannot manufacture a verified achievement.
export function fixedSubSystem({at,runner,position,slot,verified}){
  if(!slot||slot.phaseAt>=at||slot.deadline<=at)return null;
  if(slot.phase==='generating')return {kind:'offer',generation:slot.generation,actor:'S'};
  if(slot.phase==='active'&&verified===true&&atStation(position))
    return {kind:'sub-achieve',generation:slot.generation,actor:runner,verified:true};
  return null;
}
