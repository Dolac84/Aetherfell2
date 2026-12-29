// The map's miniature, headless: it opens and closes over its data's times, forms on the ground before you and fits between walls, shows the halls below, stays where it was opened, and marks places and friends.
import { BOOK_MAP, CONTENT } from '../src/content';
import { MiniMap, miniBase, miniEase, miniFront, miniSpan } from '../src/render/miniMap';
import { RUNE_SHOW } from '../src/content/runeShow';
import { pagePlace } from '../src/render/bookMap';
import { camBasis } from '../src/render/gpu/glUtil';
import { fitted, mapIn, screened, standBefore } from '../src/render/mapStand';
import { LatticeSampler, latticeSpot } from '../src/sim/world/underworld';
import type { Location, ReadonlyTiles } from '../src/types';
import { check, failures, world } from './smokeKit';

const d = CONTENT.miniMap;
const { sim, me } = world();
const x = me.pos.x;
const y = me.pos.y;
const mini = new MiniMap();
let px = x;
const play = (seconds: number): ReturnType<MiniMap['step']> => {
  let f: ReturnType<MiniMap['step']> = null;
  for (let t = 0; t < seconds; t += 1 / 60) f = mini.step(1 / 60, sim.state, me, px, y, me.z, me.z);
  return f;
};

check('closed, the miniature draws nothing', mini.step(1 / 60, sim.state, me, x, y, me.z, me.z) === null);
check('the opening eases in and settles at 1', miniEase(0) === 0 && miniEase(1) === 1 && miniEase(0.5) > 0.5);
mini.open = true;
const lead = d.stream.delay + d.stream.fly;
const first = play(lead * 0.95);
check('the ring of runes is drawn before the first block lands', !!first && first.ring > 0.9 && first.front === 0 && mini.streaming);
const half = play(d.open.seconds / 2 + lead * 0.05);
check('halfway open, the land has only grown part of the way out', !!half && half.front > 0 && half.front < d.radius + d.open.band, half ? `${half.front.toFixed(2)} m` : 'none');
const full = play(d.open.seconds);
check('all of it standing, the hand is free again', !mini.streaming && !!mini.pour?.built);
check('fully open, all the land stands', !!full && full.shown === 1 && full.front === miniFront(1, d));
check('fully open, the base sits over the ground it stands on', !!full && Math.abs(full.base - (me.z + d.height)) < 1e-6, full ? `${(full.base - me.z).toFixed(2)} m over your feet` : '');
check('while opening, the base starts at your feet', Math.abs(miniBase(me.z, 0, d) - (me.z + d.height * (1 - d.open.lift))) < 1e-6);
{
  // A crowd of made-up places round you, some found, a few past the rim, and a friend far off.
  const base = sim.state.locations[0];
  const kind = (base?.kind ?? 'village') as Location['kind'];
  const made: Location[] = Array.from({ length: d.marks.places + 12 }, (_, i) => {
    const k = i < d.marks.places + 6 ? 40 + i * 30 : d.reach + 200 + i;
    return { id: 9000 + i, kind, name: `Place ${i}`, pos: { x: x + k * Math.cos(i), y: y + k * Math.sin(i) }, radius: 20, discovered: i % 2 === 0, populated: false };
  });
  sim.enqueue({ type: 'join', playerId: 'friend', name: 'Friend' });
  sim.step();
  const fid = sim.state.players['friend'];
  const friend = fid !== undefined ? sim.state.entities.get(fid) : undefined;
  if (friend) {
    friend.pos.x = x + d.reach * 3;
    friend.pos.y = y;
  }
  const crowd = { ...sim.state, locations: made };
  const f = mini.step(1 / 60, crowd, me, x, y, me.z, me.z);
  const places = f ? f.marks.filter((m) => m.kind !== 2) : [];
  const pal = f?.marks.find((m) => m.kind === 2);
  check('the nearest places in reach are marked, up to the limit', places.length === d.marks.places && places.every((m) => Math.hypot(m.x - x, m.y - y) <= d.reach), `${places.length} marked`);
  check('only found places get names, no more than the limit', places.filter((m) => m.name).length === Math.min(d.marks.names, Math.ceil(d.marks.places / 2)) && places.every((m) => !m.name || m.kind === 0));
  check('a friend past the rim stands on the rim, toward them', !!pal && Math.abs(Math.hypot(pal.x - x, pal.y - y) - d.reach * 0.96) < 1e-6 && pal.x > x && pal.name === 'Friend', pal ? `${Math.hypot(pal.x - x, pal.y - y).toFixed(0)} m out` : 'no friend mark');
}
{
  // It stays where it was opened while you walk round it, and folds away once you walk off.
  const at = mini.step(1 / 60, sim.state, me, x + 2, y - 1.5, me.z + 0.3, me.z + 0.3);
  check('walking round it, it stays where it was opened', !!at && at.x === x && at.y === y && !!full && at.base === full.base);
  let gone = mini.step(1 / 60, sim.state, me, x + d.leave + 1, y, me.z, me.z);
  for (let t = 0; t < d.close.wait + 0.1; t += 1 / 60) gone = mini.step(1 / 60, sim.state, me, x + d.leave + 1, y, me.z, me.z);
  check('walking off, it folds away and says so', mini.folded && !mini.open && !!gone && gone.shown < 1);
  mini.folded = false;
  for (let t = 0; t < d.close.wait + d.close.seconds + 0.1; t += 1 / 60) mini.step(1 / 60, sim.state, me, x, y, me.z, me.z);
  mini.open = true;
  const fresh = mini.step(1 / 60, sim.state, me, x + 30, y, me.z, me.z);
  check('opened again elsewhere, it stands at the new spot', !!fresh && fresh.x === x + 30 && !mini.folded);
  px = x + 30;
  play(miniSpan(d) + 0.1);
}
{
  // The real sky hangs over it: clouds from the world's own layers (storm cores rain), under a standing eye; none under rock.
  const drawn = CONTENT.sky.layers.filter((l) => l.height >= d.sky.from && l.height <= d.sky.to);
  check('the sky over it shows real cloud layers, rain clouds among them', drawn.length >= 2 && drawn.some((l) => l.rain), drawn.map((l) => l.name).join(','));
  check('its clouds hang under a standing eye (1.5 m)', d.height + d.up + d.sky.gap + d.sky.depth < 1.5);
  const open = mini.step(1 / 60, sim.state, me, px, y, me.z, me.z)?.sky;
  const was = sim.state.realm;
  const under = Object.keys(CONTENT.realms).find((k) => !CONTENT.realms[k]?.sky);
  if (under) sim.state.realm = under;
  const none = mini.step(1 / 60, sim.state, me, px, y, me.z, me.z);
  mini.open = true;
  const below = mini.step(1 / 60, sim.state, me, px, y, me.z, me.z);
  sim.state.realm = was;
  check('it does not follow you into another realm', none === null);
  mini.step(1 / 60, sim.state, me, px, y, me.z, me.z);
  mini.folded = false;
  check('over the world it has a sky, under the land none', open === true && !!under && !!below && !below.sky);
  mini.open = true;
  play(miniSpan(d) + 0.1);
}
mini.open = false;
const sinking = play(d.close.wait + d.close.seconds / 2);
check('closing, it sinks back before it goes', !!sinking && sinking.shown < 1 && sinking.shown > 0);
check('closed again, nothing is drawn', play(d.close.seconds) === null);

{
  // Its blocks come and go in a steady stream, through a book held out for as long as they do.
  const dt = 1 / 60;
  const go = (n: number): { rates: number[]; sum: number; on: number; gaps: number } => {
    const r = { rates: [] as number[], sum: 0, on: 0, gaps: 0 };
    let was = mini.streaming;
    for (let t = 0; t < n; t += dt) {
      mini.step(dt, sim.state, me, px, y, me.z, me.z);
      r.sum += mini.rate * dt;
      if (Math.abs(mini.rate) > 0.01) r.rates.push(Math.abs(mini.rate));
      if (mini.streaming) r.on += dt;
      if (mini.streaming !== was) r.gaps++;
      was = mini.streaming;
    }
    return r;
  };
  mini.open = true;
  const out = go(miniSpan(d) + 0.2);
  const mean = out.rates.reduce((a, b) => a + b, 0) / out.rates.length;
  check('opening, the whole land lands, never much of it at once', Math.abs(out.sum - 1) < 1e-6 && Math.max(...out.rates) < mean * 2.2, `peak ${(Math.max(...out.rates) / mean).toFixed(2)} of the mean`);
  check('the book is out for it, once', out.gaps === 1 && out.on > lead && out.on < miniSpan(d), `${out.on.toFixed(2)} s`);
  mini.open = false;
  const back = go(d.close.wait + d.close.seconds + 0.4);
  const covers = back.on + RUNE_SHOW.shut.gather + RUNE_SHOW.shut.slam;
  const home = d.close.wait + (d.close.seconds * (miniSpan(d) - d.stream.delay)) / miniSpan(d);
  check('closing, all of it goes back, and the covers meet as the last block is in', Math.abs(back.sum + 1) < 1e-6 && back.gaps === 1 && covers >= home - 0.02 && covers < home + 0.12, `covers ${covers.toFixed(2)} s, last block ${home.toFixed(2)} s`);
  mini.open = true;
  go(lead + 0.4);
  mini.open = false;
  const turned = go(d.close.wait + d.close.seconds + 0.4);
  check('closed half built, what was out turns back', turned.sum < 0 && turned.gaps === 1 && mini.pour === null);
  mini.open = true;
  go(1);
  const was = sim.state.realm;
  sim.state.realm = Object.keys(CONTENT.realms).find((k) => k !== was) ?? was;
  check('gone to another realm, none of it follows', mini.step(dt, sim.state, me, px, y, me.z, me.z) === null && !mini.streaming);
  sim.state.realm = was;
  mini.folded = false;
}
{
  // The blocks leave from where the pages are seen, and away from your face, wherever you look.
  for (const [yaw, pitch] of [[0, 0], [2, -0.9], [-1, 0.5]] as const) {
    const cam = camBasis(yaw, pitch, 60, 1.6);
    const o = { x: -0.1, y: 0.3, z: 0.5, w: 0.3, h: 0.15, tilt: 0.7 };
    const g = pagePlace(o, cam);
    const dot = (a: readonly number[], b: readonly number[]): number => a.reduce((n, v, i) => n + v * (b[i] ?? 0), 0);
    const seen = [dot(g.at, cam.right) / dot(g.at, cam.fwd) / cam.tanY / 2, -dot(g.at, cam.up) / dot(g.at, cam.fwd) / cam.tanY / 2];
    check(`looking ${pitch}: the stream springs from the pages, away from you`, Math.abs((seen[0] ?? 9) - o.x) < 1e-6 && Math.abs((seen[1] ?? 9) - o.y) < 1e-6 && dot(g.out, cam.fwd) > 0.3 && dot(g.along, cam.up) > 0);
  }
}
{
  // It forms on the ground before you, never round you, leans with a slope, and shrinks between walls.
  type Ground = Pick<ReadonlyTiles, 'ground' | 'waterLevel' | 'info' | 'blocked'>;
  const wall = sim.tiles.info(x, y);
  const land = (h: (x: number, y: number) => number, shut: (x: number, y: number) => boolean): Ground => ({ ground: h, waterLevel: () => -99, blocked: shut, info: () => ({ ...wall, sprite: null, height: 3 }) });
  const open = land(() => 5, () => false);
  const none = { floorBelow: () => -Infinity, solidBetween: () => false };
  const s = standBefore(open, none, d, 0, 0, 5, 0.7);
  check('on open ground it stands whole, before you, you outside its rim', s.size === 1 && s.lift < 1e-6 && Math.abs(s.floor - 5) < 1e-6 && Math.abs(Math.atan2(s.y, s.x) - 0.7) < 1e-6 && Math.hypot(s.x, s.y) >= d.radius + d.before.gap - 1e-6);
  const hill = standBefore(land((px) => 5 + px * 0.2, () => false), none, d, 0, 0, 5, 0);
  check('on a slope its runes lie along the ground and its land clears it', Math.abs(hill.lean[0] - 0.2) < 0.05 && Math.abs(hill.lean[1]) < 1e-6 && hill.lift > 0, `${hill.lean[0].toFixed(2)}`);
  const hall = standBefore(land(() => 5, (_, py) => Math.abs(py) > 1.5), none, d, 0, 0, 5, 0);
  check('in a narrow passage it is made to fit', hall.size < 1 && hall.size * d.radius <= 1.5 && hall.x > hall.size * d.radius, `${(hall.size * d.radius).toFixed(2)} m`);
  const room = standBefore(open, { ...none, solidBetween: (px) => px > 3 }, d, 0, 0, 5, 0);
  check('before a wall of cells it stands on your side of it', room.x + room.size * d.radius <= 3.01, `rim at ${(room.x + room.size * d.radius).toFixed(2)} m`);
  const small = fitted(d, 0.5);
  check('made smaller it shows the same land in the same time', small.radius === d.radius / 2 && small.reach === d.reach && miniSpan(small) === miniSpan(d));
  check('names are not read through a wall', screened(open, { ...none, solidBetween: (px) => px > 1 && px < 1.5 }, { x: 0, y: 0, z: 7 }, [3, 0, -0.5]) && !screened(open, none, { x: 0, y: 0, z: 7 }, [3, 0, -0.5]));
}
{
  // Under the ground both show the halls: fine enough for a corridor, floor told apart from rock.
  const under = Object.keys(CONTENT.realms).find((k) => CONTENT.realms[k]?.ground === 'lattice') ?? '';
  const seed = sim.state.seed;
  const far = new LatticeSampler(seed);
  for (const [name, def] of [['full', d], ['small', BOOK_MAP]] as const) {
    const b = mapIn(def, under);
    let [floor, rock, wrong] = [0, 0, 0];
    for (let j = -b.reach; j < b.reach; j += b.block * 4) {
      for (let i = -b.reach; i < b.reach; i += b.block * 4) {
        const [wx, wy] = [Math.floor(x) + i, Math.floor(y) + j];
        const at = far.sample(wx, wy, b.block);
        const solid = latticeSpot(seed, wx, wy) === 'rock';
        if (solid) rock++;
        else floor++;
        if (solid ? at.built === null : at.built === null && at.floor === undefined) wrong++;
      }
    }
    check(`below, the ${name} map shows halls and rock`, mapIn(def, sim.state.realm) === def && b.block <= 2 && b.relief.houses < 0 && floor > 20 && rock > 20 && wrong === 0, `${floor} open, ${rock} rock`);
  }
}
{
  // Slow enough to follow: few clods on their way at once, each a good while in the air, home no faster than twice that.
  const across = (2 * d.reach) / d.block / d.stream.clod;
  const clods = (Math.PI / 4) * across * across;
  const air = (clods * d.stream.fly) / d.open.seconds;
  check('its clods can be told apart as they fly', air < 40 && d.stream.fly >= 0.8 && miniSpan(d) / d.close.seconds < 2.2, `${air.toFixed(0)} in the air of ${clods.toFixed(0)}`);
}
console.log(failures() === 0 ? 'miniMapSmoke: all passed' : `miniMapSmoke: ${failures()} failed`);
if (failures() > 0) (globalThis as unknown as { process: { exit: (n: number) => void } }).process.exit(1);
