// Fishing with a rod: a held pull casts, a bite is struck, a fish is hauled when it tires and given line when it runs (anyone: a traveller's button, a brain's `pullTill`)
import type { CastData, Entity, ItemId, RodDef, SimContext } from '../../types';
import { TICK_RATE, addItem, bagOf, removeItem } from '../../types';
import { isDisabled, itemDef } from '../../content';
import { herdTake } from '../herds';
import { takers, waterAt } from '../shoals';
import { seaLift } from '../swell';

const rodOf = (ctx: SimContext, e: Entity): RodDef | undefined => itemDef(ctx.content, e.actor?.weapon ?? '')?.rod;

/** Each tick, before bodies move: every rod in someone's hands, and the float out on the end of its line. */
export function angle(ctx: SimContext): void {
  for (const e of ctx.query.lively()) {
    const a = e.actor;
    if (!a) continue;
    const rod = e.dead || isDisabled(ctx.content, e.status) || (e.player?.downed ?? 0) > 0 ? undefined : rodOf(ctx, e);
    const float = a.line?.float !== undefined ? ctx.state.entities.get(a.line.float) : undefined;
    if (!rod) {
      if (float) float.dead = true;
      if (a.line) delete a.line;
      continue;
    }
    const pull = e.player ? e.player.input.attack && a.holding === null : (a.pullTill ?? 0) > ctx.state.tick;
    if (float?.cast && !float.dead) {
      const pressed = pull && !a.line?.was;
      a.line = { was: pull, held: 0, float: float.id };
      play(ctx, e, rod, float, float.cast, pull, pressed);
      continue;
    }
    // Winding up a cast: held to put more behind it, let go to throw.
    const held = a.line?.held ?? 0;
    const was = a.line?.was ?? false;
    if (pull) a.line = { was: true, held: was ? (held > 0 ? held + 1 : 0) : 1 };
    else if (was && held > 0) cast(ctx, e, rod, Math.min(1, held / ctx.content.rules.fishing.draw));
    else delete a.line;
  }
}

/** Where the line leaves the rod: out over the shoulder of whoever holds it. */
const tip = (e: Entity): { x: number; y: number; z: number } => ({ x: e.pos.x + Math.cos(e.angle) * 1.5, y: e.pos.y + Math.sin(e.angle) * 1.5, z: e.z + 2.1 });

function cast(ctx: SimContext, e: Entity, rod: RodDef, power: number): void {
  const a = e.actor;
  if (!a) return;
  const lift = Math.max(-0.4, Math.min(0.9, (e.player?.input.pitch ?? 0.2) * 0.8 + 0.35));
  const sp = rod.cast * (0.3 + 0.7 * power);
  const cos = Math.cos(e.angle);
  const sin = Math.sin(e.angle);
  const top = tip(e);
  const float = ctx.spawn('fishFloat', e.pos.x + cos * 0.6, e.pos.y + sin * 0.6, {
    z: e.z + 1.9,
    prevZ: e.z + 1.9,
    vel: { x: cos * Math.cos(lift) * sp + e.vel.x, y: sin * Math.cos(lift) * sp + e.vel.y },
    vz: Math.sin(lift) * sp,
    cast: { by: e.id, strain: 0, slack: 0 },
    tether: { ...top, len: rod.line, top },
  });
  a.line = { was: false, held: 0, float: float.id };
  ctx.emit({ type: 'line', entity: e.id, what: 'cast', x: e.pos.x, y: e.pos.y, z: e.z + 1.5 });
}

const tagOf = (ctx: SimContext, id: ItemId): string | undefined => ctx.content.rules.fishing.baits.find((t) => itemDef(ctx.content, id)?.tags?.includes(t));

/** What went on the hook: of what they carry, whatever the fish here come to best. */
function baitUp(ctx: SimContext, e: Entity, c: CastData, x: number, y: number): void {
  const pull = (tag: string): number => takers(ctx, x, y, tag).reduce((n, t) => n + t.w, 0);
  let best = pull('bare');
  for (const s of bagOf(e)) {
    const tag = tagOf(ctx, s.id);
    const w = tag ? pull(tag) : 0;
    if (w <= best) continue;
    best = w;
    c.bait = s.id;
  }
  if (c.bait) removeItem(bagOf(e), c.bait, 1);
}

const tell = (ctx: SimContext, e: Entity, text: string): void => {
  if (e.player) ctx.emit({ type: 'notice', player: e.id, text });
};

/** The float out there: flying, lying, bobbing, bitten at, or run about by a fish. */
function play(ctx: SimContext, e: Entity, rod: RodDef, float: Entity, c: CastData, pull: boolean, pressed: boolean): void {
  const F = ctx.content.rules.fishing;
  const top = tip(e);
  float.tether = { ...top, len: rod.line, top };
  const dx = float.pos.x - e.pos.x;
  const dy = float.pos.y - e.pos.y;
  const d = Math.hypot(dx, dy) || 1;
  const w = waterAt(ctx, float.pos.x, float.pos.y);
  if (!c.wet && w && w.deep >= F.least && float.z <= w.level + 0.05) {
    c.wet = true;
    baitUp(ctx, e, c, float.pos.x, float.pos.y);
    ctx.emit({ type: 'splash', x: float.pos.x, y: float.pos.y, z: w.level, force: 0.15, r: 0.2, vx: 0, vy: 0, vz: -2 });
  }
  if (!c.wet && !c.fish) fly(ctx, float, !!w);
  if (d > rod.line * 1.15) return part(ctx, e, float, 'The line parts.');
  if (c.fish?.on) return fight(ctx, e, rod, float, c, pull, d);
  if (c.wet) {
    if (!w) return drop(e, float, c);
    ride(ctx, float, w.level, c.fish ? -0.22 : 0);
    mouth(ctx, e, float, c, w.level, pressed);
  }
  // Wound in: a pull that struck nothing brings the float home.
  if (pull && !c.fish && c.strain === 0) {
    float.vel.x = (-dx / d) * rod.wind * 1.8 * (c.wet ? 1 : 1.6);
    float.vel.y = (-dy / d) * rod.wind * 1.8 * (c.wet ? 1 : 1.6);
    if (d < 1.8) drop(e, float, c);
  } else if (c.wet && !c.fish?.on) float.vel.x = float.vel.y = 0;
  // Carried off (a boat under way): the float comes along at the end of the line.
  if (c.wet && d > rod.line) {
    float.pos.x -= (dx / d) * (d - rod.line);
    float.pos.y -= (dy / d) * (d - rod.line);
  }
}

/** Through the air, down onto whatever is under it. */
function fly(ctx: SimContext, float: Entity, water: boolean): void {
  const floor = water ? -Infinity : ctx.tiles.ground(float.pos.x, float.pos.y);
  if (float.z > floor + 0.01) float.vz -= ctx.content.rules.gravity / TICK_RATE;
  if (float.z + float.vz / TICK_RATE > floor) return;
  float.z = floor;
  float.vz = 0;
  float.vel.x = float.vel.y = 0;
}

/** The float sits on the water, down by `under` when something has it. */
function ride(ctx: SimContext, float: Entity, level: number, under: number): void {
  float.z = level + seaLift(ctx, float.pos.x, float.pos.y) - 0.04 + under;
  float.vz = 0;
}

/** Something comes to the hook now and then; struck in time it is on, else it leaves, often with the bait. */
function mouth(ctx: SimContext, e: Entity, float: Entity, c: CastData, level: number, pressed: boolean): void {
  const F = ctx.content.rules.fishing;
  const { tick } = ctx.state;
  if (c.fish) {
    if (pressed) {
      c.fish.on = true;
      c.fish.run = true;
      c.fish.turn = tick + TICK_RATE;
      ctx.emit({ type: 'line', entity: e.id, what: 'strike', x: float.pos.x, y: float.pos.y, z: level });
      // A new hand is told how; an old one knows.
      if ((e.actor?.sheet.skills.labour.level ?? 1) < 3) tell(ctx, e, 'It is on. Hold to wind it in while it rests, let go when it runs.');
      return;
    }
    if (tick < c.fish.until) return;
    delete c.fish;
    const had = !!c.bait && ctx.rng.chance(0.5);
    if (had) delete c.bait;
    tell(ctx, e, had ? 'Something had the bait off your hook.' : 'A bite, and gone. Pull when the float goes under.');
    return;
  }
  if (tick % 10 !== float.id % 10) return;
  const tag = (c.bait && tagOf(ctx, c.bait)) ?? 'bare';
  const there = takers(ctx, float.pos.x, float.pos.y, tag);
  const all = there.reduce((n, t) => n + t.w, 0);
  // A thin water keeps you waiting; a shoal has the bait down before the ring has spread.
  const wait = F.bite[1] + (F.bite[0] - F.bite[1]) / (1 + all / 2);
  if (all <= 0 || !ctx.rng.chance(0.5 / wait)) return;
  let lot = ctx.rng.next() * all;
  const id = (there.find((t) => (lot -= t.w) < 0) ?? there[0])?.id;
  const f = id ? ctx.content.fish[id] : undefined;
  if (!id || !f) return;
  const kg = f.kg[0] + (f.kg[1] - f.kg[0]) * ctx.rng.next() ** 2.2;
  c.fish = { id, kg, until: tick + Math.round(F.strike * TICK_RATE), run: false, turn: 0, tired: 0, dir: ctx.rng.next() * Math.PI * 2 };
  ctx.emit({ type: 'line', entity: e.id, what: 'bite', x: float.pos.x, y: float.pos.y, z: level });
  ctx.emit({ type: 'splash', x: float.pos.x, y: float.pos.y, z: level, force: 0.2 + f.fight * 0.2, r: 0.3, vx: 0, vy: 0, vz: -2 });
}

/** A fish on: it runs and rests by turns, less the more it has spent. Hauling at a run strains the line, a slack line lets it throw the hook. */
function fight(ctx: SimContext, e: Entity, rod: RodDef, float: Entity, c: CastData, pull: boolean, d: number): void {
  const f = c.fish;
  const kind = f ? ctx.content.fish[f.id] : undefined;
  if (!f || !kind) return;
  const { tick } = ctx.state;
  const dt = 1 / TICK_RATE;
  const w = waterAt(ctx, float.pos.x, float.pos.y);
  const heavy = kind.fight * (0.6 + 0.4 * ((f.kg - kind.kg[0]) / Math.max(0.1, kind.kg[1] - kind.kg[0])));
  if (tick >= f.turn) {
    f.run = !f.run && ctx.rng.chance(1 - f.tired * 0.9);
    f.turn = tick + Math.round(TICK_RATE * (f.run ? 0.7 + ctx.rng.next() * 1.2 + heavy * (1 - f.tired) * 2 : 0.7 + ctx.rng.next() * 1.3 + f.tired * 1.5));
    f.dir = Math.atan2(float.pos.y - e.pos.y, float.pos.x - e.pos.x) + (ctx.rng.next() - 0.5) * 2;
    if (f.run && w) ctx.emit({ type: 'splash', x: float.pos.x, y: float.pos.y, z: w.level, force: 0.25 + heavy * 0.5, r: 0.5 + heavy, vx: 0, vy: 0, vz: -3 });
  }
  const skill = Math.min(0.5, (e.actor?.sheet.skills.labour.level ?? 1) * 0.04);
  const home = Math.atan2(e.pos.y - float.pos.y, e.pos.x - float.pos.x);
  let vx = 0;
  let vy = 0;
  if (f.run) {
    const sp = (1.2 + heavy * 4) * (1 - f.tired * 0.5) * (pull ? 0.35 : 1);
    vx = Math.cos(f.dir) * sp;
    vy = Math.sin(f.dir) * sp;
    f.tired = Math.min(1, f.tired + dt * (pull ? 0.16 : 0.06) * (1.4 - heavy));
  } else if (pull) {
    const sp = rod.wind * (1 - heavy * 0.45);
    vx = Math.cos(home) * sp;
    vy = Math.sin(home) * sp;
    f.tired = Math.min(1, f.tired + dt * 0.05);
  }
  const hard = f.run && (pull || d > rod.line * 0.98);
  c.strain = Math.max(0, Math.min(1, c.strain + dt * (hard ? ((0.25 + heavy * 1.1) * (1 - skill)) / rod.bears : pull ? -0.1 : -0.7)));
  c.slack = pull || f.run ? 0 : c.slack + 1;
  if (c.strain >= 1) return part(ctx, e, float, 'The line parts, and it is gone.');
  if (c.slack > TICK_RATE * 2.5 && ctx.rng.chance(0.02)) return part(ctx, e, float, 'It throws the hook.', true);
  if (hard && c.strain > 0.55 && tick % 8 === 0) ctx.emit({ type: 'line', entity: e.id, what: 'creak', x: e.pos.x, y: e.pos.y, z: e.z + 1.5 });
  float.vel.x = vx;
  float.vel.y = vy;
  if (!w) {
    // Run up onto the bank or the ice's edge: it can only come your way.
    float.pos.x += Math.cos(home) * 0.3;
    float.pos.y += Math.sin(home) * 0.3;
  } else {
    ride(ctx, float, w.level, f.run ? -0.25 : -0.12);
    if (f.run && tick % 6 === 0) ctx.emit({ type: 'splash', x: float.pos.x, y: float.pos.y, z: w.level, force: 0.1 + heavy * 0.25, r: 0.3 + heavy * 0.4, vx: vx * 0.4, vy: vy * 0.4, vz: -1.5 });
  }
  if (d < 2.2) land(ctx, e, float, f.id, f.kg, heavy);
}

/** Lifted out: into the bag it goes, and out of the count of what swims here. */
function land(ctx: SimContext, e: Entity, float: Entity, id: ItemId, kg: number, heavy: number): void {
  addItem(bagOf(e), id, 1);
  herdTake(ctx, id, float.pos.x, float.pos.y, 1);
  float.dead = true;
  if (e.actor) e.actor.sheet.skills.labour.xp += ctx.content.rules.fishing.xp * (1 + heavy * 4);
  ctx.emit({ type: 'line', entity: e.id, what: 'land', x: float.pos.x, y: float.pos.y, z: float.z });
  ctx.emit({ type: 'pickup', player: e.id, item: id, count: 1 });
  const f = ctx.content.fish[id];
  const big = f && kg > f.kg[0] + (f.kg[1] - f.kg[0]) * 0.6 ? ' A fine one.' : '';
  const name = itemDef(ctx.content, id)?.name.toLowerCase() ?? 'fish';
  tell(ctx, e, `You land ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name} of ${kg < 10 ? kg.toFixed(1) : Math.round(kg)} kilos.${big}`);
}

function part(ctx: SimContext, e: Entity, float: Entity, text: string, whole = false): void {
  float.dead = true;
  ctx.emit({ type: 'line', entity: e.id, what: whole ? 'loose' : 'part', x: e.pos.x, y: e.pos.y, z: e.z + 1.5 });
  tell(ctx, e, text);
}

/** The float back in hand, and the bait with it if nothing had it. */
function drop(e: Entity, float: Entity, c: CastData): void {
  float.dead = true;
  if (c.bait) addItem(bagOf(e), c.bait, 1);
}
