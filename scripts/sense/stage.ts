// The art and sound judge: reads `name key=value` asks, and sets a small stage in the real sim (a body, the ground, the hour) plus a filled-in event to look at or listen to
import { CONTENT } from '../../src/content';
import type { Entity, SimEvent, TileKind } from '../../src/types';
import type { Simulation } from '../../src/sim';
import { arena, spawner, world } from '../smokeKit';

export interface Ask {
  name: string;
  opts: Record<string, string>;
}
/** Words name things; key=value belongs to the name before it (or to all, when it comes first). `*` in a name matches any id in `known`. */
export function asksOf(words: readonly string[], known: readonly string[]): Ask[] {
  const all: Record<string, string> = {};
  const out: Ask[][] = [];
  for (const w of words) {
    const eq = w.indexOf('=');
    if (eq > 0) {
      const [k, v] = [w.slice(0, eq), w.slice(eq + 1)];
      const last = out.at(-1);
      if (last) for (const a of last) a.opts[k] = v;
      else all[k] = v;
      continue;
    }
    const re = new RegExp(`^${w.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    const hits = w.includes('*') ? known.filter((k) => re.test(k)) : [w];
    if (!hits.length) throw new Error(`nothing is called ${w}`);
    out.push(hits.map((name) => ({ name, opts: { ...all } })));
  }
  return out.flat();
}
/** The ids nearest in spelling, for a name that is not known. */
export function near(name: string, known: readonly string[]): string {
  const n = name.toLowerCase();
  const hits = known.filter((k) => k.toLowerCase().includes(n) || (k.length > 3 && n.includes(k.toLowerCase())));
  return hits.length ? `did you mean: ${hits.slice(0, 12).join(', ')}` : 'no such art, thing, item, surface, effect, rune or event';
}

/** The ground each kept world was last given. */
const laid = new WeakMap<Simulation, string>();
const ids = new WeakMap<Simulation, number>();
export interface Stage {
  sim: Simulation;
  me: Entity;
  /** The body asked for (`who=`), `far` metres ahead of you and facing you; else you. */
  who: Entity;
}
/** The nearest level spot (a slope would bury what stands ahead, and muffle it). */
export function flatWorld(): { sim: Simulation; me: Entity } {
  const w = world();
  for (let k = 1; k < 400; k++) {
    const [x, y] = [18000 + Math.round(Math.cos(k) * k * 8), 18000 + Math.round(Math.sin(k) * k * 8)];
    const g = w.sim.tiles.ground(x, y);
    if (g < 1 || [3, 6, 9].some((d) => [[d, 0], [-d, 0], [0, d], [0, -d]].some(([i = 0, j = 0]) => Math.abs(w.sim.tiles.ground(x + i, y + j) - g) > d * 0.04))) continue;
    arena(w.sim, w.me, x, y);
    return w;
  }
  throw new Error('no level ground for the stage');
}
/** who= far= holds= wears=region:item,.. role= act=<posture> speed= hurt=0..1 floor=<material> hour=0..24 day= rain=0..1 */
export function stage(o: Record<string, string>, on = flatWorld()): Stage {
  const { sim, me } = on;
  const s = sim.state;
  me.angle = 0;
  s.weather.day = Number(o.day ?? 7);
  s.weather.time = Number(o.hour ?? 12) / 24;
  s.weather.hold = Number(o.rain ?? 0);
  if (o.floor && o.floor !== laid.get(sim)) {
    laid.set(sim, o.floor);
    const kind = Object.keys(CONTENT.tiles).find((k) => CONTENT.tiles[Number(k)]?.material === o.floor && !CONTENT.tiles[Number(k)]?.solid);
    if (kind === undefined) throw new Error(`no ground of ${o.floor}`);
    for (let y = -20; y <= 20; y++) for (let x = -20; x <= 20; x++) sim.tiles.setKind(Math.floor(me.pos.x) + x, Math.floor(me.pos.y) + y, Number(kind) as TileKind);
    me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
  }
  let who = me;
  if (o.who) {
    if (!CONTENT.things[o.who]) throw new Error(`no thing '${o.who}': ${near(o.who, Object.keys(CONTENT.things))}`);
    const x = me.pos.x + Number(o.far ?? 2.5);
    const z = sim.tiles.ground(x, me.pos.y);
    // The same individual (its id picks its voice and colours) whoever was staged before it.
    sim.state.nextEntityId = ids.get(sim) ?? sim.state.nextEntityId;
    ids.set(sim, sim.state.nextEntityId);
    who = spawner(sim).spawn(o.who, x, me.pos.y, { z, prevZ: z });
    who.angle = Math.PI;
  }
  if (o.role) who.npc = { ...who.npc, name: 'A B', role: o.role, home: { x: 0, y: 0 }, haunts: {}, locationId: 0, questId: null, stock: [] } as unknown as NonNullable<Entity['npc']>;
  if (who.actor) {
    who.actor.onGround = true;
    if (o.holds) who.actor.weapon = o.holds;
    if (o.act) who.actor.act = { stance: o.act, since: s.tick, until: 1e9 };
  }
  if (o.wears) who.worn = Object.fromEntries(o.wears.split(',').map((w) => [w.slice(0, w.indexOf(':')), w.slice(w.indexOf(':') + 1)]));
  if (o.hurt) who.hp = who.maxHp * (1 - Number(o.hurt));
  if (o.speed) who.vel = { x: 0, y: Number(o.speed) };
  return { sim, me, who };
}

const plain = (v: string): unknown => (v === 'true' ? true : v === 'false' ? false : v === 'null' ? null : v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v);
/** An event of `type` done by (or to) the staged body, every common field given a likely value; `o` overrides any. */
export function eventOf(type: string, st: Stage, o: Record<string, string>): SimEvent {
  (globalThis as { reseed?: () => void }).reseed?.();
  const { me, who } = st;
  const far = who === me ? Number(o.far ?? 2.5) : 0;
  const [x, y] = [who.pos.x + Math.cos(who.angle) * far, who.pos.y + Math.sin(who.angle) * far];
  const spot = /^(ignited|burntOut|doused|froze|thawed|doorToggled|doorJammed|tileBroken|strain)$/.test(type);
  const base = {
    type, entity: who.id, target: who.id, source: me.id, speaker: who.id, player: me.id, a: who.id, b: me.id, by: me.id, def: who.def,
    x: spot ? Math.floor(x) : x, y: spot ? Math.floor(y) : y, z: who.z + 1, tx: x + 4, ty: y, tz: who.z + 1, to: who.z,
    power: 0.6, strength: 0.6, force: 0.5, speed: 6, damage: 8, amount: 10, strain: 0.8, r: 0.3, vx: 0, vy: 0, vz: -4, count: 1, wind: 6, worth: 10, lost: 1, mood: 'roused', says: 'charge', cry: '',
    blocked: false, parried: false, recoil: false, soft: false, open: true, clean: true, on: true, coin: true, alarm: false, barred: true, ammo: true, kind: 'cut', weapon: 'cut',
    dir: 'right', angle: 0, stage: 'full', region: 'arms', how: 'yielded', what: 'cast', act: 'take', material: 'stone', surface: 'grass', tile: 1,
    spell: 'fire', rune: 'fire', status: 'burning', skill: 'blade', level: 2, recipe: 'planks', item: 'bread', thing: who.def, text: 'Well met, traveller. The road is long.', name: 'Oldmoor', place: 0, locationId: 0, owner: 'x', craft: 0, station: 0, bell: who.id, land: null,
  };
  if (spot) (base as { z?: number }).z = undefined;
  if (type === 'handled') base.how = 'take';
  if (type === 'living') base.act = 'rolled';
  const given = Object.fromEntries(Object.entries(o).filter(([k]) => k in base).map(([k, v]) => [k, plain(v)]));
  return { ...base, ...given } as unknown as SimEvent;
}
