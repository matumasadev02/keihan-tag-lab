import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateSeedRegistry,seedFor} from './seed-registry.mjs';
const cfg=JSON.parse(readFileSync(new URL('./seed-registry.json',import.meta.url),'utf8'));
assert.equal(validateSeedRegistry(cfg),true);
for(const [kind,min,max] of [['development',100000,199999],['training',200000,299999],['evaluation',300000,399999],['robustness',400000,499999]]){
 assert.equal(seedFor(cfg,kind,0),min);
 assert.equal(seedFor(cfg,kind,99999),max);
 assert.throws(()=>seedFor(cfg,kind,100000),RangeError);
}
assert.throws(()=>seedFor(cfg,'legacy',0),TypeError);
assert.throws(()=>validateSeedRegistry({...cfg,ranges:{...cfg.ranges,training:{min:199999,max:299999}}}),RangeError);
assert.throws(()=>validateSeedRegistry({...cfg,ranges:{...cfg.ranges,training:{min:65535,max:99999}}}),RangeError);
assert.throws(()=>validateSeedRegistry({...cfg,fixedControl:{...cfg.fixedControl,expectedMatches:39}}),TypeError);
console.log('Phase 5 seed registry and M0 manifest checks passed');
