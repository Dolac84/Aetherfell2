// Where a body's parts are in the world, and which of them a blade meets first along its path: the look sets the plane it swings through, the swing's angle the way it comes
import { bodyHeight, bodyOf, isFloored, rowAt, thingDef, valueAt } from '../content';
import type { BodyRegionId, Entity, SimContext, ThingDef } from '../types';
import { limbCount } from './limbs';
import { lostLimbs } from '../content/hands';

/** One part as an upright cylinder in the world; `region` null for a thing that is all one piece. */
interface PartAt {
  region: BodyRegionId | null;
  /** Which limb of it, for a part with limbs. */
  limb?: number;
  x: number;
  y: number;
  r: number;
  z0: number;
  z1: number;
}

export interface Look {
  yaw: number;
  /** Radians above level. */
  lift: number;
}

/** What the blade met: how close it passed (0 square on), how far round its swing (radians) and out along it (m). */
export interface Met {
  region: BodyRegionId | null;
  limb?: number;
  tier: number;
  turn: number;
  out: number;
  x: number;
  y: number;
  z: number;
}

/** A body lying down is this much of its height. */
const LYING = 0.35;
/** How near (m) the blade must pass: square on first, then a graze; the last also forgives an unsteady eye. */
const TIERS = [0.05, 0.16, 0.3];
/** Reaching down, a body leans into it: this share more reach straight down. */
const LEAN = 0.6;
/** How far out a blade `reach` long gets going `dz` up (unit vector): leaning into it downward, never further off along the ground. */
const extent = (reach: number, dz: number): number => Math.min(reach * (1 + LEAN * Math.max(0, -dz)), reach / Math.max(0.2, Math.sqrt(1 - dz * dz)));
/** How far from its middle (body radii) a beast's front and back legs stand. */
const HAUNCH = 0.7;
const TURN = 0.06;
const OUT = 0.1;

const gapTo = (p: PartAt, x: number, y: number, z: number): number => Math.hypot(Math.max(0, Math.hypot(p.x - x, p.y - y) - p.r), Math.max(0, p.z0 - z, z - p.z1));

/** The parts still on a body, from its paperdoll boxes (`struck` where the box is no place on the body). */
export function partsOf(ctx: SimContext, e: Entity, def: ThingDef = thingDef(ctx.content, e.def)): PartAt[] {
  const c = ctx.content;
  const tick = ctx.state.tick;
  const { radius } = bodyOf(c, tick, e, def);
  const tall = bodyHeight(c, tick, e, def) * (isFloored(c, e) ? LYING : 1);
  const [cos, sin] = [Math.cos(e.angle), Math.sin(e.angle)];
  const beast = limbCount(ctx, def, 'legs') > 2;
  const out: PartAt[] = [];
  for (const region of def.wears ?? []) {
    const d = c.gear.regions[region];
    if (!d) continue;
    const boxes = d.struck?.at ?? d.at;
    const count = limbCount(ctx, def, region);
    const lost = lostLimbs(e, region);
    const pairs = Math.ceil(count / boxes.length);
    for (let k = 0; k < Math.max(count, boxes.length); k++) {
      const b = boxes[k % boxes.length];
      if (!b || lost.includes(k)) continue;
      // A beast on four legs carries its head out in front, one pair of legs under its chest and one under its rump.
      const along = pairs > 1 ? HAUNCH * (1 - (2 * Math.floor(k / boxes.length)) / (pairs - 1)) : beast && region === 'head' ? 1 : 0;
      const fore = (d.struck?.fore ?? along) * radius;
      const side = (b.x + b.w / 2 - 0.5) * 2 * radius;
      out.push({ region, ...(count > 0 ? { limb: k } : {}), x: e.pos.x + cos * fore - sin * side, y: e.pos.y + sin * fore + cos * side, r: b.w * radius, z0: e.z + tall * (1 - b.y - b.h), z1: e.z + tall * (1 - b.y) });
    }
  }
  if (out.length === 0) out.push({ region: null, x: e.pos.x, y: e.pos.y, r: radius, z0: e.z, z1: e.z + tall });
  return out;
}

/** Height of a body's eyes in the world: where its look, and so its blow, starts from. */
export function eyeOf(ctx: SimContext, e: Entity): number {
  const c = ctx.content;
  return e.z + (e.player ? c.viewFeel.eye.height * (e.actor?.crouch ? c.rules.crouch.height : 1) : bodyHeight(c, ctx.state.tick, e) * 0.9);
}

/** How far above level a body looks: a traveller's view, else where its brain aimed the swing under way. */
export function lookOf(ctx: SimContext, e: Entity): Look {
  const p = e.player?.input;
  if (p) return { yaw: e.angle, lift: p.tilt ?? Math.atan(p.pitch * ctx.content.rules.items.lookTan) };
  const aim = e.actor?.swing?.aim;
  return { yaw: e.angle + (aim?.yaw ?? 0), lift: aim?.lift ?? 0 };
}

/**
 * Swings a blade `reach` long from the eye through the look, coming the way `angle` goes (radians on screen), and finds
 * the first part of `o` it meets: a chop comes down on whatever is highest under it however low the look, a sweep at the
 * look's height meets the near side first, a thrust goes where the look points.
 */
export function bladeMeets(ctx: SimContext, e: Entity, o: Entity, look: Look, angle: number, reach: number): Met | null {
  if (Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) > reach + bodyOf(ctx.content, ctx.state.tick, o).radius) return null;
  const parts = partsOf(ctx, o);
  const [cy, sy, cl, sl] = [Math.cos(look.yaw), Math.sin(look.yaw), Math.cos(look.lift), Math.sin(look.lift)];
  const [ca, sa] = [Math.cos(angle), Math.sin(angle)];
  // The way the blade moves as it crosses the middle of the view: across to the right, less up.
  const sx = -sy * ca + sl * cy * sa;
  const syy = cy * ca + sl * sy * sa;
  const sz = -cl * sa;
  const [back, on] = rowAt(ctx.content.rules.combat.swings, angle).path;
  const eye = eyeOf(ctx, e);
  const first: (Met | undefined)[] = [];
  const steps = Math.max(1, Math.ceil((back + on) / TURN));
  for (let i = 0; i <= steps && !first[0]; i++) {
    const turn = -back + ((back + on) * i) / steps;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const [dx, dy, dz] = [cl * cy * c + sx * s, cl * sy * c + syy * s, sl * c + sz * s];
    const far = extent(reach, dz);
    for (let out = OUT; out <= far + 1e-6 && !first[0]; out += OUT) {
      const [x, y, z] = [e.pos.x + dx * out, e.pos.y + dy * out, eye + dz * out];
      let gap = Infinity;
      let near: PartAt | undefined;
      for (const p of parts) {
        const g = gapTo(p, x, y, z);
        if (g < gap) [gap, near] = [g, p];
      }
      if (!near) break;
      for (let tier = 0; tier < TIERS.length; tier++) if (gap <= (TIERS[tier] ?? 0)) first[tier] ??= { region: near.region, ...(near.limb !== undefined ? { limb: near.limb } : {}), tier, turn, out, x, y, z: Math.max(near.z0, Math.min(near.z1, z)) };
    }
  }
  return first.find((m) => m) ?? null;
}

/** The part of `o` something flying at `at` with speed `v` goes into: the first on its way through, else the one it passes nearest. */
export function flightMeets(ctx: SimContext, o: Entity, at: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }): PartAt {
  const parts = partsOf(ctx, o);
  const speed = Math.max(1e-3, Math.hypot(v.x, v.y, v.z));
  let best = Infinity;
  let pick = parts[0] as PartAt;
  for (let s = -0.5; s <= 1.5 && best > 0; s += 0.05) {
    const [x, y, z] = [at.x + (v.x / speed) * s, at.y + (v.y / speed) * s, at.z + (v.z / speed) * s];
    for (const p of parts) {
      const g = gapTo(p, x, y, z);
      if (g < best) [best, pick] = [g, p];
    }
  }
  return pick;
}

/**
 * Where a brain aims a blow at `foe`: a part it can reach, by how much of a fight lands there and how the swing leans;
 * one who reads a fight (`read` 0..1) goes for the unarmoured and the already hurt. Nothing in reach: the nearest part. `yaw` is off the foe's middle.
 */
export function aimBlow(ctx: SimContext, e: Entity, foe: Entity, angle: number, reach: number, read: number): Look {
  const eye = eyeOf(ctx, e);
  const regions = ctx.content.gear.regions;
  const flat = (p: PartAt): number => Math.max(0.1, Math.hypot(p.x - e.pos.x, p.y - e.pos.y));
  const mid = (p: PartAt): number => (p.z0 + p.z1) / 2;
  const fdef = thingDef(ctx.content, foe.def);
  const parts = partsOf(ctx, foe).map((p) => {
    const drop = eye - mid(p);
    const d = Math.hypot(flat(p), drop);
    const d2 = regions[p.region ?? ''];
    const most = (d2?.limb?.share ?? 0) * foe.maxHp;
    const hurt = most > 0 && p.region ? Math.min(1, (foe.limbHarm?.[p.region]?.[p.limb ?? 0] ?? 0) / most) : 0;
    const worn = p.region !== null && foe.worn?.[p.region] ? 1 - read * 0.6 : 1;
    const boxes = Math.max((d2?.struck?.at ?? d2?.at)?.length ?? 1, p.region && p.limb !== undefined ? limbCount(ctx, fdef, p.region) : 0);
    return { p, over: d - p.r - extent(reach, -drop / d), w: (((d2?.cover ?? 1) * valueAt(d2?.aim, angle, 1)) / boxes) * worn * (1 + read * hurt) };
  });
  const inReach = parts.filter((q) => q.over <= 0);
  let pick = parts.reduce((a, b) => (b.over < a.over ? b : a)).p;
  let roll = ctx.rng.next() * inReach.reduce((n, q) => n + q.w, 0);
  for (const q of inReach) {
    pick = q.p;
    if ((roll -= q.w) <= 0) break;
  }
  const off = Math.atan2(pick.y - e.pos.y, pick.x - e.pos.x) - Math.atan2(foe.pos.y - e.pos.y, foe.pos.x - e.pos.x);
  return { yaw: Math.atan2(Math.sin(off), Math.cos(off)), lift: Math.atan2(mid(pick) - eye, flat(pick)) };
}
