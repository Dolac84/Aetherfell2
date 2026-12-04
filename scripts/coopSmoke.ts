// Headless co-op checks: two players in one world, friends' inputs arriving late, twice or in bursts,
// bad messages, the shared journal/quests/places reaching friends, saving and loading with a friend
// present, places keeping their creatures until you arrive, and places never filled twice.
// The checks themselves live in coopInputs.ts, coopWorld.ts and coopFar.ts; this runs them in order.
import './coopInputs';
import './coopWorld';
import './coopFar';
import { failures } from './smokeKit';

const failed = failures();
if (failed) throw new Error(`${failed} co-op check(s) failed`);
console.log('all co-op checks passed');
