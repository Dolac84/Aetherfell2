// Headless checks for the core mechanics: content validation, frost and ice, throwables, glider,
// weapons, keys and locked chests, fire traps, status rules, data content, brains, and combat.
// Prints PASS/FAIL per check. The checks live in mechanicsBasics.ts and mechanicsDeep.ts.
import './mechanicsBasics';
import './mechanicsDeep';
import { failures } from './smokeKit';

const failed = failures();
if (failed) throw new Error(`${failed} mechanics check(s) failed`);
console.log('all mechanics checks passed');
