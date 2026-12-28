// TALL GRASS: patches stand where the land puts them; an edge mows them, a fist or a floor above does not; the cut stays low, grows back, burns and comes back; coin is rare; it hides who crouches
import { CONTENT, gather } from '../src/content';
import { BLADES, BLADE_KINDS, bladeShade, bladeShare, bladesOn } from '../src/content/tallGrass';
import { BladePlots } from '../src/render/gpu/gpuBladePlots';
import { bladeLayout } from '../src/render/gpu/gpuBlades';
import { TILES, tileCode } from '../src/content/tiles';
import { shapeId } from '../src/content/shapes';
import { inGrass } from '../src/sim/sight';
import type { Rng, SimContext, SimEvent } from '../src/types';
import { emptyInput, packKey, shapeByte } from '../src/types';
import { check, failures } from './smokeKit';
import { flatten, openSpot, run, world } from './matterKit';

const [TALL, CUT, BURNT, GRASS] = ['tallGrass', 'cutGrass', 'burntGrass', 'grass'].map(tileCode) as [number, number, number, number];
const { sim, me } = world();
const ctx = (sim as unknown as { ctx: SimContext }).ctx;

// The land: patches here and there, never a carpet, and open ground between.
let tall = 0;
let all = 0;
for (let y = -1024; y < 1024; y += 3) for (let x = -1024; x < 1024; x += 3) {
  const f = TILES[sim.tiles.kind(x, y)]?.floor;
  if (f !== 'grass' && f !== 'brush') continue;
  all++;
  if (bladesOn(sim.tiles.kind(x, y))) tall++;
}
check('tall grass stands in patches on open grass, most of it left short', tall / all > 0.05 && tall / all < 0.25, `${((tall / all) * 100).toFixed(1)}% of grassy ground`);
check('every grass named by a tile is a kind of blade', Object.values(TILES).every((t) => t.blades === undefined || !!BLADE_KINDS[t.blades]));
const layout = bladeLayout();
check('no two blades of a tile share a ground pixel', layout.length === BLADES.count && new Set(layout.map((b) => b.y * BLADES.texels + b.x)).size === BLADES.count);
const shares = Array.from({ length: BLADES.range + 1 }, (_, d) => bladeShare(d));
check('grass is thickest at the feet and thins out all the way to nothing', shares[1] === 1 && shares.every((v, d) => d === 0 || v <= (shares[d - 1] ?? 0)) && shares.every((v, d) => d === 0 || (shares[d - 1] ?? 0) - v < 0.25) && shares[BLADES.range] === 0);
check('the ground is darkest under tall grass, lifts where it is mown, and open ground is left alone', bladeShade(TALL) === 1 && bladeShade(CUT) > 0 && bladeShade(CUT) < bladeShade(TALL) / 2 && bladeShade(GRASS) === 0, `${bladeShade(TALL)} tall, ${bladeShade(CUT).toFixed(2)} cut`);

let sends = 0;
const card = new Proxy({}, { get: (_, k) => (k === 'bufferData' ? () => void sends++ : () => ({})) }) as WebGL2RenderingContext;
const plots = new BladePlots(card);
/** Chunks of grass sent to the card while the eye looks about for a while. */
const looked = (): number => { const was = sends; for (let i = 0; i < 90; i++) plots.update(me.pos, sim.tiles, i / 60); return sends - was; };

const open = openSpot(sim, Math.floor(me.pos.x), Math.floor(me.pos.y));
const [OX, OY] = [Math.floor(open.x), Math.floor(open.y)];
const stand = (weapon: string | null, high = 0): void => {
  flatten(sim, OX, OY, 6, TALL);
  me.pos = { x: OX + 0.5, y: OY + 0.5 };
  me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y) + high;
  if (me.actor) me.actor.weapon = weapon;
};
const count = (k: number): number => {
  let n = 0;
  for (let y = OY - 6; y <= OY + 6; y++) for (let x = OX - 6; x <= OX + 6; x++) if (sim.tiles.kind(x, y) === k) n++;
  return n;
};
let seq = 0;
/** One blow at the grass ahead; a blow that never came would prove nothing. */
const swing = (): SimEvent[] => {
  const ev: SimEvent[] = [];
  for (let i = 0; i < 50; i++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, 0), attack: i === 2 } });
    ev.push(...sim.step());
  }
  if (!ev.some((e) => e.type === 'swing')) check('the blow is swung', false);
  return ev;
};
const blade = 'gear:sword:iron:common';
const club = 'gear:hammer:iron:common';

stand(null);
swing();
check('a fist lays no grass low', count(CUT) === 0);
stand(club);
swing();
check('  ... nor does a club', count(CUT) === 0, club);
stand(blade);
looked();
const still = looked();
const seen = swing();
const mown = looked();
const laid = count(CUT);
check('one swing of a blade mows the swathe in front', laid >= 2 && laid <= 12, `${blade}: ${laid} tiles`);
check('  ... each told to everyone as grass broken, so all see and hear it', seen.filter((e) => e.type === 'tileBroken' && e.tile === TALL).length === laid);
check('  ... and only the land that was cut is sent to the card again', still === 0 && mown >= 1 && mown <= 4, `${still} then ${mown}`);
check('  ... none of it behind', sim.tiles.kind(OX - 2, OY) === TALL);
for (let i = 0; i < 40; i++) sim.step();
check('  ... and it stays cut', count(CUT) === laid);
check('  ... until it grows back by itself, not at once', (() => {
  const key = packKey(OX + 1, OY);
  const due = sim.state.later.get(key) ?? 0;
  if (due < sim.state.tick + 20 * 60 * 5) return false;
  sim.state.later.set(key, 0);
  for (let i = 0; i < 80; i++) sim.step();
  return sim.tiles.kind(OX + 1, OY) === TALL;
})(), `cut ${sim.tiles.kind(OX + 1, OY) === CUT}, later ${sim.state.later.get(packKey(OX + 1, OY))}`);

// From a cell floor three metres up, the grass below is out of reach.
stand(blade);
const top = Math.floor(sim.tiles.ground(me.pos.x, me.pos.y)) + 3;
for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) sim.state.volume.set(OX + i, OY + j, top, shapeByte(shapeId('cube'), 0), tileCode('woodWall'));
me.z = me.prevZ = top + 1;
swing();
check('a swing on a floor above cuts nothing on the ground under it', count(CUT) === 0 && me.z > top, `z ${me.z.toFixed(1)} over ${top}`);
for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) sim.state.volume.set(OX + i, OY + j, top, 0, 0);

// Hiding: crouched among the blades you are seen from nearer; standing over them on a floor you are not hidden.
stand(null);
const low = inGrass(ctx, me);
me.z += 3;
const over = inGrass(ctx, me);
me.z -= 3;
sim.tiles.setKind(OX, OY, CUT);
check('tall grass hides who is down in it, not who is above it or in stubble', low < 0.6 && over === 1 && inGrass(ctx, me) === 1, `${low} ${over}`);

// Coin: a rare glint, by the real roll.
const y = TILES[TALL]?.yield;
let coins = 0;
let fibre = 0;
const rng: Rng = ctx.rng;
for (let i = 0; y && i < 6000; i++) for (const s of gather(CONTENT, y, me, rng)) { if (s.id === 'coin') coins++; else fibre++; }
check('cutting it drops a silver coin about once in seventy tufts, plant fibre now and then', coins > 50 && coins < 140 && fibre > 500, `${coins} coins, ${fibre} fibre in 6000`);

// Fire: it burns to ash and comes back.
stand(null);
me.pos = { x: OX + 20.5, y: OY + 0.5 };
sim.state.queues.effects.push({ target: { kind: 'tile', x: OX, y: OY }, effects: [{ type: 'heat', amount: 1 }], scale: 1, source: null, from: null });
sim.state.weather.wind = { x: 5, y: 0 };
sim.state.weather.windTarget = { x: 5, y: 0 };
let burnt = 0;
for (let i = 0; i < 40 && burnt < 12; i++) { run(sim, 20); burnt = count(BURNT); }
check('in a breeze a spark runs through a patch and leaves ash', burnt >= 12, `${burnt} tiles`);
check('  ... which greens over again by itself', TILES[BURNT]?.later?.into === CUT && TILES[CUT]?.later?.into === TALL && TILES[CUT]?.floor === TILES[GRASS]?.floor);
if (failures()) throw new Error(`${failures()} tall grass check(s) failed`);
console.log('all tall grass checks passed');
