// Casts every form x element x augment for real (on the ground, and standing on 3D cells) and checks each one reaches its target
import type { Simulation } from '../src/sim';
import { CONTENT, spellFor } from '../src/content';
import type { EffectRequest, Entity, RuneId, SimEvent } from '../src/types';
import { Tile } from '../src/types';
import { CUBE, STONE, check, failures, flatten, gz, openSpot, run, world } from './matterKit';
import { sheetOf } from './smokeKit';

const elements = CONTENT.runeOrder.filter((id) => CONTENT.runes[id]?.essence).map((id) => [id]);
// The twists count as elements of their own.
elements.push(['life', 'earth'], ['fire', 'water']);
const forms = CONTENT.runeOrder.filter((id) => CONTENT.runes[id]?.form);
const augments = ['', ...CONTENT.runeOrder.filter((id) => CONTENT.runes[id]?.augment)];

const { sim, me } = world(6161);
const spot = openSpot(sim, me.pos.x, me.pos.y);
const X = Math.floor(spot.x);
const Y = Math.floor(spot.y);
sheetOf(me).runes = [...CONTENT.runeOrder];
sheetOf(me).maxMana = 99999;

// Every effect request pushed, to see who a spell reached.
let log: EffectRequest[] = [];
const q = sim.state.queues as { effects: EffectRequest[] };
let arr = spy(q.effects);
function spy(a: EffectRequest[]): EffectRequest[] {
  const push = a.push.bind(a);
  a.push = (...xs: EffectRequest[]): number => {
    log.push(...xs);
    return push(...xs);
  };
  return a;
}
Object.defineProperty(q, 'effects', { get: () => arr, set: (v: EffectRequest[]) => (arr = spy(v)), configurable: true });

function spawnAt(thing: string, x: number, y: number, z: number): Entity {
  const ctx = (sim as unknown as { ctx: { spawn: (t: string, x: number, y: number, i?: object) => Entity } }).ctx;
  return ctx.spawn(thing, x, y, { z, prevZ: z });
}

/** The scene: flat stone, or a raised floor of stone cells; you at its west end facing east. */
function scene(s: Simulation, onCell: boolean): number {
  flatten(s, X, Y, 14, Tile.Flagstone as 0);
  for (const e of [...s.state.entities.values()]) if (e !== me && Math.hypot(e.pos.x - X, e.pos.y - Y) < 300) s.state.entities.delete(e.id);
  const g = gz(s, X, Y);
  // Nothing built over the scene but the floor laid here.
  for (let k = g - 2; k < g + 12; k++) for (let j = -6; j <= 6; j++) for (let i = -6; i <= 14; i++) s.state.volume.set(X + i, Y + j, k, 0, 0);
  let z = s.tiles.ground(X + 0.5, Y + 0.5);
  if (onCell) {
    for (let j = -5; j <= 5; j++) for (let i = -4; i <= 12; i++) s.state.volume.set(X + i, Y + j, g + 2, CUBE, STONE);
    z = g + 3;
  }
  me.pos.x = me.prev.x = X + 0.5;
  me.pos.y = me.prev.y = Y + 0.5;
  me.z = me.prevZ = z;
  me.vel.x = me.vel.y = me.vz = 0;
  me.angle = 0;
  me.hp = me.maxHp;
  me.status = {};
  if (me.actor) {
    delete me.actor.aura;
    delete me.actor.brand;
  }
  sheetOf(me).mana = sheetOf(me).maxMana;
  delete sheetOf(me).channel;
  return z;
}

/** Casts the spell and says what went wrong, or '' when it reached what it should. */
function trial(runes: RuneId[], onCell: boolean): string {
  const def = spellFor(CONTENT, runes.join('+'));
  if (!def) return 'does not compose';
  const z = scene(sim, onCell);
  const d = def.delivery;
  const near = d.type === 'brand' ? 1.3 : d.type === 'nova' ? 3.5 : 5;
  const wolf = spawnAt('wolf', X + 0.5 + near, Y + 0.5, z);
  if (wolf.actor) wolf.actor.lastAttacker = me.id;
  // Aimed at its chest, as a player would.
  const pitch = Math.atan2(0.55 - 1.45, near) / 0.9;
  run(sim, 1, () => ({ prepare: runes }));
  log = [];
  const events: SimEvent[] = [];
  const seen = new Set<number>();
  let zone = false;
  let aura = false;
  let cast = false;
  let roam = { far: 0, ahead: false };
  for (let t = 0; t < 140 && !(cast && t > def.channel + 90); t++) {
    // Hold the wolf where it stands (it would run at you or flee the fire); a glyph's target walks onto it.
    wolf.freeze = 5;
    const glyph = [...sim.state.entities.values()].find((e) => e.projectile?.mode === 'rest');
    if (glyph && t % 30 === 29) {
      wolf.pos.x = glyph.pos.x + 0.3;
      wolf.pos.y = glyph.pos.y;
    }
    const swing = d.type === 'brand' && cast && t === def.channel + 4;
    events.push(...run(sim, 1, () => ({ cast: t === 0, attack: swing, pitch })));
    if (events.some((e) => e.type === 'spellCast' && e.entity === me.id)) cast = true;
    for (const e of sim.state.entities.values()) {
      if (e.projectile?.spell === def.id && e.projectile.mode !== 'zone') seen.add(e.id);
      if (e.projectile?.mode === 'zone') zone = true;
      if (e.projectile?.mode === 'sprite' && t > def.channel + 30) {
        const dx = e.pos.x - me.pos.x;
        const dy = e.pos.y - me.pos.y;
        roam = { far: Math.max(roam.far, Math.hypot(dx, dy)), ahead: roam.ahead || (dx * Math.cos(me.angle) + dy * Math.sin(me.angle) > 0.5 && e.z < me.z + 2) };
      }
    }
    if (me.actor?.aura || me.actor?.brand) aura = true;
  }
  for (const e of [...sim.state.entities.values()]) if (e.projectile || e === wolf) sim.state.entities.delete(e.id);
  if (!cast) return 'never let go';
  const shot = def.shot ? spellFor(CONTENT, def.shot) : null;
  const on = (who: Entity, list: readonly unknown[] | undefined): number => log.filter((r) => r.target.kind === 'entity' && r.target.id === who.id && r.effects === list).length;
  if (d.type === 'body') {
    if (!aura || on(me, def.hit) < 3) return `aura pulsed ${on(me, def.hit)} times`;
  } else if (d.type === 'sprite') {
    if (!seen.size || on(wolf, shot?.hit) < 1) return 'sprite never struck the foe';
    if (!roam.ahead || roam.far > d.roam + 1) return `sprite not roaming in sight near you (ahead ${roam.ahead}, ${roam.far.toFixed(1)} m out)`;
  } else {
    if (d.type === 'brand' && !aura) return 'brand never soaked in';
    if (on(wolf, def.hit) < 1) return 'never reached the foe';
  }
  if (def.zone > 0 && !zone) return 'burst did not linger';
  if (def.copies > 1) {
    const n = d.type === 'beam' ? events.filter((e) => e.type === 'spellBeam').length : d.type === 'nova' ? on(wolf, def.hit) : d.type === 'bolt' || d.type === 'glyph' || d.type === 'sprite' ? seen.size : def.copies;
    if (n < def.copies) return `${n} of ${def.copies} copies`;
  }
  return '';
}

// Let the world settle around the scene first (you arrive from far away).
scene(sim, false);
run(sim, 40);

let tried = 0;
const broken: string[] = [];
for (const el of elements)
  for (const f of forms)
    for (const a of augments) {
      const runes = [...el, f, ...(a ? [a] : [])];
      tried++;
      const why = trial(runes, false);
      if (why) broken.push(`${runes.join('+')}: ${why}`);
    }
check('every element x form x augment reaches its target on the ground', broken.length === 0, `${tried} spells${broken.length ? `; ${broken.slice(0, 6).join('; ')}` : ''}`);

const onCells: string[] = [];
for (const el of elements)
  for (const f of forms) {
    const why = trial([...el, f], true);
    if (why) onCells.push(`${[...el, f].join('+')}: ${why}`);
  }
check('and every element x form works standing on a floor of 3D cells', onCells.length === 0, onCells.slice(0, 6).join('; '));

const big = trial(['fire', 'lightning', 'beam', 'grand', 'wide', 'twin', 'twin', 'seek', 'linger', 'swift'], false);
check('a huge spell of many runes still works', !big, big);

// Seeking: a foe off to the side is found by bolts, beams, waves and novas that would miss it.
{
  const missed: string[] = [];
  for (const f of ['bolt', 'beam', 'wave', 'nova']) {
    for (const seek of [false, true]) {
      const runes = ['fire', f, ...(seek ? ['seek'] : [])];
      const def = spellFor(CONTENT, runes.join('+'));
      const z = scene(sim, false);
      const wolf = spawnAt('wolf', X + 0.5 + Math.cos(0.85) * 7, Y + 0.5 + Math.sin(0.85) * 7, z);
      run(sim, 1, () => ({ prepare: runes }));
      log = [];
      for (let t = 0; t < 70; t++) {
        wolf.freeze = 5;
        run(sim, 1, () => ({ cast: t === 0, pitch: -0.12 }));
      }
      const hit = log.some((r) => r.target.kind === 'entity' && r.target.id === wolf.id && r.effects === def?.hit);
      for (const e of [...sim.state.entities.values()]) if (e.projectile || e === wolf) sim.state.entities.delete(e.id);
      if (hit !== seek) missed.push(`${runes.join('+')} ${hit ? 'hit' : 'missed'}`);
    }
  }
  check('Seek finds a foe off to the side that the plain form misses', missed.length === 0, missed.join('; '));
}

// Lightning on a soaked body hurts twice as much.
{
  const z = scene(sim, false);
  const a = spawnAt('wolf', X + 5.5, Y + 0.5, z);
  const b = spawnAt('wolf', X + 5.5, Y + 3.5, z);
  b.status.wet = 200;
  sim.state.queues.effects.push({ target: { kind: 'entity', id: a.id }, effects: [{ type: 'damage', amount: 10, kind: 'shock' }], source: null, from: null });
  sim.state.queues.effects.push({ target: { kind: 'entity', id: b.id }, effects: [{ type: 'damage', amount: 10, kind: 'shock' }], source: null, from: null });
  run(sim, 2);
  const da = a.maxHp - a.hp;
  const db = b.maxHp - b.hp;
  check('lightning hurts a soaked body twice as much', db > da * 1.6, `${da.toFixed(1)} vs ${db.toFixed(1)}`);
  sim.state.entities.delete(a.id);
  sim.state.entities.delete(b.id);
}

if (failures()) throw new Error(`${failures()} spell form check(s) failed`);
