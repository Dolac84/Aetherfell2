// Headless checks that every picture is built, not hand-drawn: props grow from forms, colour
// regions survive painting, and each individual wears its own colours over a shared shape.
// Prints PASS/FAIL per check.
import { CONTENT, dirAngle, validateContent } from '../src/content';
import { ArtBank, artPaintBudget, artVariants, assemble, variantSeed } from '../src/render/entities/assembler';
import { artColours, artFeatures } from '../src/render/entities/artGrow';
import { curveOf, hitCurve, radiusAt } from '../src/render/entities/bodyCurve';
import { swatch } from '../src/render/palette';
import { dressed, outfitted } from '../src/render/entities/gearArt';
import { outline } from '../src/render/entities/paintFinish';
import { itemCard } from '../src/render/entities/itemCard';
import type { ArtDef, ArtPart, Entity, SwingDir } from '../src/types';
import { SpriteRenderer } from '../src/render/entities/spriteRenderer';
import { moveFrame } from '../src/render/entities/artSprites';
import { project, type Camera } from '../src/render/raycaster/camera';
import { spawner, world } from './smokeKit';
import { crumble, CRUMBLE, inCut, type DrawnBody } from '../src/render/vfx/crumble';
import { Motes } from '../src/render/vfx/motes';
import { Breaks } from '../src/render/vfx/breaks';
import { Tile, shapeByte } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

check('content (palettes, prop forms, dress colours) validates', validateContent(CONTENT).length === 0, validateContent(CONTENT).join('; '));

// 1. Every thing with a picture is a look, a form or a loose item: nothing falls back to hand-drawn art.
{
  const missing = Object.entries(CONTENT.things)
    .filter(([, t]) => t.sprite !== null && t.sprite !== 'item' && !(t.sprite in CONTENT.art))
    .map(([k]) => k);
  check('every prop and creature is built from parts', missing.length === 0, missing.join(', '));
  const empty: string[] = [];
  for (const [id, t] of Object.entries(CONTENT.things)) {
    const f = t.sprite ? CONTENT.art[t.sprite] : undefined;
    if (!f || !t.sprite) continue;
    const s = new ArtBank(assemble(t.sprite, f, 0), 1).sprite('idle', 0, 0);
    const filled = s.px.reduce((n, c) => n + (c !== 0 ? 1 : 0), 0);
    if (filled < 20) empty.push(`${id} (${filled} px)`);
  }
  check('every prop and creature paints a picture', empty.length === 0, empty.join(', '));
}

// 2. Colour regions: one painted shape, many colourings.
{
  const oak = CONTENT.art.oak;
  if (oak) {
    const s = new ArtBank(assemble('oak', oak, 1), 1).sprite('idle', 0, 0);
    const regions = s.code ? s.code.reduce((n, c) => n + (c ? 1 : 0), 0) : 0;
    check('grown pictures keep their colour regions', regions > 50, `${regions} region pixels`);
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) seen.add(Array.from(artColours(oak, i * 101 + 5)).join(','));
    check('placed copies of one shape wear different colours', seen.size >= 10, `${seen.size} of 12 distinct`);
  } else check('oak form exists', false);
  const wolf = CONTENT.art.wolf;
  if (wolf) {
    const a = assemble('wolf', wolf, 2);
    const shared = a.key === assemble('wolf', wolf, 2).key;
    const differ = Array.from(artColours(wolf, 1)).join(',') !== Array.from(artColours(wolf, 2)).join(',');
    const bank = new ArtBank(a, 1);
    const walk = bank.sprite('walk', 2, 3);
    const moves = Array.from(walk.px).join(',') !== Array.from(bank.sprite('walk', 6, 3).px).join(',');
    check('wolves share a picture but not their colours', shared && differ && !!walk.code, `same picture ${shared}, own colours ${differ}`);
    check('things with a gait animate their joints', moves);
  } else check('wolf art exists', false);
  // A walk shows from the front and back too (feet lift, body sways), not only side on: the outline changes.
  for (const [id, least] of [['villager', 40], ['deer', 22]] as const) {
    const d = CONTENT.art[id];
    if (!d) continue;
    const bank = new ArtBank(assemble(id, d, 0), 1);
    for (const dir of [2, 6]) {
      const a = bank.sprite('walk', 0, dir).px;
      let most = 0;
      for (let f = 1; f < 8; f++) {
        const b = bank.sprite('walk', f, dir).px;
        let n = 0;
        for (let i = 0; i < a.length; i++) if ((a[i] ?? 0) >>> 24 !== 0 !== ((b[i] ?? 0) >>> 24 !== 0)) n++;
        most = Math.max(most, n);
      }
      check(`a walking ${id} visibly steps seen ${dir === 2 ? 'from the front' : 'from behind'}`, most >= least, `outline changes by ${most} px`);
    }
  }
}

// 3. Palettes drift a little, never wildly, and stay stable per seed.
{
  let worst = 0;
  let stable = true;
  for (let i = 0; i < 200; i++) {
    const c = swatch('@bark', i);
    if (c !== swatch('@bark', i)) stable = false;
    const r = c & 255;
    const g = (c >>> 8) & 255;
    const b = (c >>> 16) & 255;
    // Distance to the nearest bark swatch.
    let best = Infinity;
    for (const h of CONTENT.palettes.bark?.swatches ?? []) {
      const n = parseInt(h.slice(1), 16);
      best = Math.min(best, Math.hypot(r - ((n >> 16) & 255), g - ((n >> 8) & 255), b - (n & 255)));
    }
    worst = Math.max(worst, best);
  }
  check('palette picks stay near their swatches and repeat per seed', stable && worst < 40, `furthest ${worst.toFixed(1)} away`);
  check('a fixed #colour stays exact', swatch('#102030', 9) === (0xff000000 | (0x30 << 16) | (0x20 << 8) | 0x10) >>> 0);
}

// Out of painting time, a creature never stands in with a picture from another side (it would face the wrong way).
{
  const bank = new ArtBank(assemble('wolf', CONTENT.art['wolf'] as ArtDef, 0), -1);
  artPaintBudget(1000);
  const side = bank.sprite('idle', 0, 0);
  artPaintBudget(-1);
  const walking = bank.sprite('walk', 3, 0);
  const front = bank.sprite('overhead', 1, 6);
  artPaintBudget(1000);
  check('out of time, a stand-in picture faces the same way', walking === side && front !== side);
}

// Gear shows on bodies: a shell per covered part in the piece's colour and texture, the held item at the hand.
{
  const bare = CONTENT.art['raider'] as ArtDef;
  const dressed = (worn: Record<string, string>, held: string | null): ArtDef => outfitted('raider', bare, { id: 3, worn, actor: { weapon: held } } as unknown as Entity)?.def ?? bare;
  const iron = dressed({ torso: 'gear:cuirass:iron:common', head: 'gear:helm:iron:common' }, null);
  const hide = dressed({ torso: 'gear:cuirass:leather:common@4', head: 'gear:helm:leather:common' }, null);
  const added = (d: ArtDef) => d.parts.slice(bare.parts.length);
  const covered = bare.parts.filter((p) => p.wear === 'torso' || p.wear === 'head').length;
  const big = (q: ArtPart, p: ArtPart): boolean => [0, 1, 2].every((k) => Number(q.size[k]) >= Number(Array.isArray(p.size[k]) ? (p.size[k] as number[])[0] : p.size[k]) * 0.6);
  const shelled = bare.parts.filter((p) => (p.wear === 'torso' || p.wear === 'head') && added(iron).some((q) => q.shape === p.shape && q.parent === (p.id ?? p.parent) && big(q, p)));
  check('worn armour is a shell over every part it covers', shelled.length === covered && covered > 0, `${shelled.length} shelled, ${covered} parts`);
  const same = added(iron).every((p, i) => JSON.stringify([p.at, p.size, p.shape]) === JSON.stringify([added(hide)[i]?.at, added(hide)[i]?.size, added(hide)[i]?.shape]));
  check('iron and leather share a silhouette, not a colour or texture', same && added(iron)[0]?.color !== added(hide)[0]?.color && added(iron)[0]?.surface === 'metal' && added(hide)[0]?.surface !== 'metal');
  const armed = dressed({}, 'gear:sword:steel:common');
  const hand = bare.parts.find((p) => p.wear === 'hand');
  const card = added(armed);
  check('a held item is its bag picture on one card in the hand, swinging with its arm', card.length === 1 && card[0]?.card === 'gear:sword:steel:common' && card[0]?.parent === hand?.parent);
  const pix = (d: ArtDef): number => new ArtBank(assemble('raider', d, 0), 1, itemCard).sprite('idle', 0, 2).px.filter((c) => c).length;
  check('the held picture is stamped onto the body picture', pix(armed) > pix(bare), `${pix(armed)} vs ${pix(bare)} pixels`);
  const plain = outfitted('raider', bare, { id: 4, actor: { weapon: null } } as unknown as Entity);
  check('nothing worn or held leaves the body as it is', plain === null);
}

// 9. Creatures and people animate in the real draw order: each frame's painting time opens before
// anything picks a picture, so a walker shows new moments of its stride from every side, not one still per side.
{
  const { sim, me } = world();
  const { spawn } = spawner(sim);
  const sprites = new SpriteRenderer();
  for (const kind of ['wolf', 'villager']) {
    const w = spawn(kind, me.pos.x + 6, me.pos.y, {});
    if (w.ai) w.ai.think = 1e9;
    const pics = new Set<unknown>();
    for (let f = 0; f < 240; f++) {
      const a = (f / 240) * Math.PI * 2;
      w.vel.x = Math.cos(a) * 1.5;
      w.vel.y = Math.sin(a) * 1.5;
      w.angle = a; // the sim turns a walker's body to where it goes (sim/ai/gait); pictures follow the body
      const cam = { x: me.pos.x, y: me.pos.y, z: me.z + 1.6, yaw: 0, pitch: 0 } as Camera;
      artPaintBudget(-1); // last frame's painting time is long over
      const bb = sprites.collect(project(cam, 320, 200), sim.state, sim.tiles, me.id, () => 1, f / 60, new Map());
      const mine = bb.find((b) => Math.abs(b.x - w.pos.x) < 0.01 && Math.abs(b.y - w.pos.y) < 0.01);
      if (mine) pics.add(mine.sprite);
    }
    sim.state.entities.delete(w.id);
    check(`a walking ${kind} shows many pictures while turning a full circle (stride frames from every side)`, pics.size >= 24, `${pics.size} pictures`);
  }
}

// 9b. A body that walks is drawn from 16 sides near the eye (half sides between the 8), from 8 far off (no more painting
// for crowds); walking round a standing person shows each.
{
  const { sim, me } = world();
  const { spawn } = spawner(sim);
  const sprites = new SpriteRenderer();
  const sides = (dist: number): number => {
    const w = spawn('villager', me.pos.x + 3, me.pos.y, {});
    if (w.ai) w.ai.think = 1e9;
    sim.state.cheats = { ...sim.state.cheats, stopAi: true };
    const pics = new Set<unknown>();
    for (let f = 0; f < 320; f++) {
      const a = (f / 320) * Math.PI * 2;
      const cam = { x: w.pos.x + Math.cos(a) * dist, y: w.pos.y + Math.sin(a) * dist, z: me.z + 1.6, yaw: a + Math.PI, pitch: 0 } as Camera;
      artPaintBudget(-1);
      const bb = sprites.collect(project(cam, 320, 200), sim.state, sim.tiles, me.id, () => 1, 0, new Map());
      const mine = bb.find((b) => Math.abs(b.x - w.pos.x) < 0.01 && Math.abs(b.y - w.pos.y) < 0.01);
      if (mine) pics.add(mine.sprite);
    }
    sim.state.entities.delete(w.id);
    return pics.size;
  };
  const near = sides(5);
  const far = sides(24);
  check('walking round a person near the eye shows 16 sides of them, far off 8', near >= 16 && far <= 9, `${near} near, ${far} far`);
  const bank = new ArtBank(assemble('raider', CONTENT.art.raider as ArtDef, 0), 1);
  const sig = (s: { px: Uint32Array }): string => Array.from(s.px).join(',');
  check('a half side is its own picture, between the whole sides beside it', sig(bank.sprite('idle', 0, 2.5)) !== sig(bank.sprite('idle', 0, 2)) && sig(bank.sprite('idle', 0, 2.5)) !== sig(bank.sprite('idle', 0, 3)));
  const oak = new ArtBank(assemble('oak', CONTENT.art.oak as ArtDef, 1), 1);
  check('a thing that does not walk keeps whole sides', oak.sprite('idle', 0, 2.5) === oak.sprite('idle', 0, 2) || oak.sprite('idle', 0, 2.5) === oak.sprite('idle', 0, 3));
}

// Body moves: every swing direction and the throw is its own picture, and the picture follows the sim's timing.
{
  const bank = new ArtBank(assemble('raider', CONTENT.art['raider'] as ArtDef, 0), 1);
  artPaintBudget(1000);
  const sig = (s: { px: Uint32Array; w: number }): string => `${s.w}:${s.px.reduce((n, c, i) => (n + ((c >>> 24) > 0 ? i * 7 : 0)) % 1000003, 0)}`;
  const looks = (['overhead', 'thrust', 'left', 'right', 'throw'] as const).map((m) => sig(bank.sprite(m, 1, 2)));
  check('each swing direction and the throw winds up its own way', new Set(looks).size === looks.length && !looks.includes(sig(bank.sprite('idle', 0, 2))));
  const actor = (a: object): Entity => ({ actor: { swing: null, charge: null, ...a } }) as unknown as Entity;
  const sw = (t: number) => moveFrame(actor({ swing: { dir: 'left', t, strikeAt: 8, recover: 20, struck: false, power: 0 } }), undefined, 0);
  const ch = moveFrame(actor({ charge: { dir: 'overhead', t: 30, hold: 0, full: true } }), undefined, 0);
  check('the body winds up while charging and holds it, lands its blow on the tick it strikes, then follows through', ch?.[0] === 'overhead' && ch[1] === 1 && sw(0)?.[1] === 1 && sw(8)?.[1] === 3 && sw(19)?.[1] === 5);
  const th = moveFrame(actor({}), 10, 10.03);
  check('a throw plays from the moment the item leaves the hand, then ends', th?.[0] === 'throw' && th[1] === 3 && moveFrame(actor({}), 10, 12) === null);
  check('every move role a body uses is known to the moves table', validateContent(CONTENT).every((p) => !p.includes('move')));
}

// Crumble: a thrown thing breaking against a wall bursts off it, spreads out, bounces and comes to rest; on ground and on a 3D cell.
for (const onCell of [false, true]) {
  const { sim, me } = world();
  const x = Math.floor(me.pos.x) + 0.5;
  const y = Math.floor(me.pos.y) + 0.5;
  let fz = sim.tiles.ground(x, y);
  if (onCell) {
    const z0 = Math.floor(fz) + 2;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) sim.state.volume.set(Math.floor(x) + i, Math.floor(y) + j, z0, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
    for (let j = -3; j <= 3; j++) for (let k = 1; k <= 3; k++) sim.state.volume.set(Math.floor(x) + 2, Math.floor(y) + j, z0 + k, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
    fz = z0 + 1;
  } else for (let j = -3; j <= 3; j++) sim.tiles.setKind(Math.floor(x) + 2, Math.floor(y) + j, Tile.StoneWall as 0);
  const wallX = Math.floor(x) + 2;
  const sprite = { w: 8, h: 8, px: new Uint32Array(64).fill(0xff4080c0), worldW: 0.4, worldH: 0.4 };
  const c = new Motes();
  crumble(c, { x: wallX - 0.3, y, z: fz + 0.6, sprite, scale: 1, flip: false, colours: null, vx: 9, vy: 0, vz: -1 }, x - 6, y, sim.state.volume, null, true);
  let topZ = 0;
  let back = 0, y0 = Infinity, y1 = -Infinity;
  for (let t = 0; t < 240; t++) {
    c.update(1 / 60, { x: 0, y: 0 }, sim.tiles, sim.state.volume);
    for (let n = 0; n < c.count; n++) topZ = Math.max(topZ, c.data[n * 12 + 2] ?? 0);
    // One second on, before any fade: how many came back off the wall (a little: the hit soaks up most of the speed).
    // Spread is read then too: by the end most crumbs may have faded (random lifetimes), leaving one and no spread.
    if (t === 59) for (let n = 0; n < c.count; n++) {
      if ((c.data[n * 12] ?? 0) < wallX - 0.3) back++;
      y0 = Math.min(y0, c.data[n * 12 + 1] ?? 0);
      y1 = Math.max(y1, c.data[n * 12 + 1] ?? 0);
    }
  }
  let past = 0, off = 0;
  for (let n = 0; n < c.count; n++) {
    const cx = c.data[n * 12] ?? 0, cy = c.data[n * 12 + 1] ?? 0, cz = c.data[n * 12 + 2] ?? 0;
    if (cx > wallX && Math.abs(cy - y) < 3) past++;
    if (Math.abs(cz - Math.max(sim.tiles.ground(cx, cy), sim.state.volume.floorBelow(cx, cy, cz + 0.1))) > 0.05) off++;
  }
  const at = onCell ? ' (3D cell)' : '';
  check(`crumbs of a thing thrown into a wall stay this side of it${at}`, c.count > 0 && past === 0, `${past} past of ${c.count}`);
  check(`they burst back off the wall and spread out${at}`, back > 10 && y1 - y0 > 0.2, `${back} back, spread ${(y1 - y0).toFixed(2)} m`);
  check(`they bounce, then most lie on the floor${at}`, topZ > fz + 0.7 && off * 5 < c.count, `top ${(topZ - fz).toFixed(2)} m, ${off} of ${c.count} still tumbling`);
}

// Crumble of a death by a weapon blow: only the pixels in the blow's path fly off along its shove (a sweep: a band across the
// middle, a chop: one down it, a thrust: a hole), wider with charge, at the shove's speed; the rest keep the body's motion.
// A thrown thing shattering never sends a pixel faster than the thing was going. On ground and on a 3D cell.
for (const onCell of [false, true]) {
  const { sim, me } = world();
  const x = Math.floor(me.pos.x) + 0.5, y = Math.floor(me.pos.y) + 0.5;
  let z = sim.tiles.ground(x, y);
  if (onCell) {
    z = Math.floor(z) + 3;
    sim.state.volume.set(Math.floor(x), Math.floor(y), z - 1, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
  }
  const at = onCell ? ' (3D cell)' : '';
  const sprite = { w: 20, h: 20, px: new Uint32Array(400).fill(0xff4080c0), worldW: 1, worldH: 1 };
  const body = (vx: number): DrawnBody => ({ x, y, z, sprite, scale: 1, flip: false, colours: null, vx, vy: 0, vz: 0 });
  const kx = 12;
  const fastest = kx * CRUMBLE.knock * (1 + CRUMBLE.knockSpread / 2) + 0.8; // + the body's own 0.5 m/s and a little jitter
  const cuts = (dir: SwingDir, power: number): { cut: number; wrong: number; tooFast: number } => {
    const c = new Motes();
    const b = new Breaks();
    // The eye looks along +x, so the picture's sideways axis is +y and the shove (+x) is straight away from it.
    const drawn = { takeDrawn: () => body(0.5), tileDrawn: () => null, limbDrawn: () => null };
    const ev = (e: Parameters<Breaks['onEvent']>[0]): void => b.onEvent(e, sim.state, drawn, c, x - 6, y, 1, sim.tiles, sim.state.volume);
    ev({ type: 'hit', target: 7, source: 1, damage: 9, blocked: false, parried: false, x, y, z, dir, angle: dirAngle(dir), power, killed: true, knock: { x: kx, y: 0 } });
    ev({ type: 'death', entity: 7, def: me.def, x, y });
    const reach = dir === 'thrust' ? CRUMBLE.hole[0] + (CRUMBLE.hole[1] - CRUMBLE.hole[0]) * power : CRUMBLE.cut[0] + (CRUMBLE.cut[1] - CRUMBLE.cut[0]) * power;
    let cut = 0, wrong = 0, tooFast = 0;
    for (let n = 0; n < c.count; n++) {
      const u = (c.data[n * 12 + 1] ?? 0) - y, v = (c.data[n * 12 + 2] ?? 0) - z - 0.5;
      const inside = inCut(dirAngle(dir), u, v, reach);
      const knocked = (c.vel[n * 3] ?? 0) > 0.5 * Math.min(CRUMBLE.knockMax, kx * CRUMBLE.knock);
      if (knocked) cut++;
      if (knocked !== inside) wrong++;
      if (Math.hypot(c.vel[n * 3] ?? 0, c.vel[n * 3 + 1] ?? 0) > fastest) tooFast++;
    }
    return { cut, wrong, tooFast };
  };
  for (const dir of ['left', 'overhead', 'thrust', 'downRight', 'upLeft'] as const) {
    const tap = cuts(dir, 0), full = cuts(dir, 1);
    check(`a ${dir} kill knocks off only the pixels in its path, more when charged${at}`, tap.cut > 0 && full.cut > tap.cut && tap.wrong + full.wrong === 0, `cut ${tap.cut} -> ${full.cut}, ${tap.wrong + full.wrong} wrong`);
    check(`  ... no faster than the blow shoved${at}`, tap.tooFast + full.tooFast === 0, `${tap.tooFast + full.tooFast} too fast`);
  }
  const c = new Motes();
  crumble(c, body(9), x - 6, y, sim.state.volume, null, true);
  let top = 0;
  for (let n = 0; n < c.count; n++) top = Math.max(top, Math.hypot(c.vel[n * 3] ?? 0, c.vel[n * 3 + 1] ?? 0, c.vel[n * 3 + 2] ?? 0));
  check(`a thrown thing's crumbs never fly faster than it hit${at}`, c.count > 0 && top <= 9 * CRUMBLE.shatter.energy + 1e-3, `fastest ${top.toFixed(2)} of 9 m/s`);
}

// Turned drums: a ray from the side meets one exactly where its radius says, and only between its ends.
{
  const n = [0, 0, 0];
  let off = 0;
  for (const c of [[1, 1, 1], [0.62, 1, 0.8], [1, 0.76, 0.56], [0.15, 0.85, 1]] as const) {
    for (let y = -0.95; y < 1; y += 0.1) off = Math.max(off, Math.abs(3 - hitCurve(curveOf(c), -3, y, 0, 1, 0, 0, n) - radiusAt(c, y)));
    if (hitCurve(curveOf(c), -3, 1.05, 0, 1, 0, 0, n) >= 0) off = 9;
  }
  check('a turned limb is as wide as its curve says, all the way up', off < 1e-6, `off by ${off}`);
}

// Styles: everyone has one way of wearing their hair, only the bearded a beard, and the few shapes drawn differ among themselves.
{
  const of = (v: number, features: string[] = [], id = 'villager'): string[] => artFeatures(CONTENT.art[id]!, variantSeed(id, v), { features });
  const in_ = (fs: string[], group: string): string[] => fs.filter((f) => f.startsWith(`${group}.`));
  const shapes = (id: string): string[][] => Array.from({ length: artVariants(CONTENT.art[id]!) }, (_, v) => of(v, [], id));
  const all = shapes('villager');
  const people = ['villager', 'child', 'hexer', 'raider', 'player'];
  const right = (f: string[]): boolean => in_(f, 'hair').length === 1 && ['beard', 'hat'].every((g) => in_(f, g).length === (f.includes(g) ? 1 : 0));
  const wrong = people.filter((id) => !shapes(id).every(right));
  check('everyone wears one hair style, a beard style only with a beard and a hat style only with a hat', !wrong.length, wrong.join());
  check('no child has a beard or a bald head', shapes('child').every((f) => !in_(f, 'beard').length && !f.includes('hair.bald')));
  const styles = new Set(all.flatMap((f) => in_(f, 'hair')));
  check('villagers wear their hair in many ways', styles.size >= 5, [...styles].join(', '));
  check('a style asked for is the one worn', in_(of(0, ['hair.bun']), 'hair').join() === 'hair.bun');
}

// A person's outline: a thick part's outer corners fall dark with the rest of the rim, never bright specks.
{
  const [w, h, grey] = [12, 12, 0xff808080];
  const px = new Uint32Array(w * h);
  const shape = (o: number): boolean => { const [i, j] = [o % w, Math.floor(o / w)]; return j > 1 && j < 10 && i > (j < 4 ? 3 : 1) && i < (j < 4 ? 8 : 10); };
  for (let o = 0; o < w * h; o++) if (shape(o)) px[o] = grey;
  outline(px, new Float32Array(w * h).fill(1), w, h, undefined, true);
  check('no corner of a body is lit brighter than its middle', px.every((c) => c === 0 || (c & 255) <= 128));
}

// Armour: the slope of the shoulders is covered, but bands and plates lie on the chest alone.
{
  const def = CONTENT.art['villager']!;
  const over = (parts: readonly ArtPart[]): number => {
    const d = { ...def, parts: [...parts] };
    return dressed(`shoulders-${parts.length}`, d, { torso: 'gear:cuirass:iron:common' }, null, null).def.parts.length - d.parts.length;
  };
  const slope = def.parts.filter((p) => p.plain);
  check('armour over the shoulders is one plain plate', slope.length === 1 && over(def.parts) - over(def.parts.filter((p) => !p.plain)) === 1);
}

if (failed) throw new Error(`${failed} art check(s) failed`);
console.log('all art checks passed');
