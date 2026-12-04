// WATER: rivers and lakes carve the land and stand at their own height (not just sea level); shores, bridges where ways
// cross water, ports with quays and piers. Checks: the same on every run, tiles agree with the water function, the
// water is level across a river and the banks do not leak, a body floats at the river's height and walks over a bridge
// deck, bridges and piers are cells of the 3D layer (so they burn like any timber), water puts fire out on the ground,
// and the far view, saves and friends see the same water.
// The checks live in waterLand.ts, waterBridges.ts, waterPorts.ts and waterBodies.ts; this runs them in order.
import './waterLand';
import './waterBridges';
import './waterPorts';
import './waterBodies';
import { failures } from './smokeKit';

const failed = failures();
if (failed) throw new Error(`${failed} water check(s) failed`);
console.log('all water checks passed');
