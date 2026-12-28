// Spell motes: the bloom of a bolt bursting, cones, novas, wards, the casting hand and a bolt's trail, all from the spell's blended look
import type { CastGather, DeliveryType, MoteLook, SpellDef, SpellLook, SpellPart } from '../../types';
import { SPELL_OPACITY } from '../../content/particles';
import { TAU } from './particleKinds';

/** Where spell motes go (the particle system) and its running clock in seconds. */
export interface SpellSink {
  mote(m: MoteLook, x: number, y: number, z: number, vx: number, vy: number, vz: number, sizeMul?: number, lifeMul?: number): void;
  readonly clock: number;
  /** How solid the motes added next are (set per spell part by `see`). */
  opacity: number;
}

function see(out: SpellSink, look: SpellLook, part: SpellPart): void {
  out.opacity = look.anchors?.includes(part) ? 1 : SPELL_OPACITY[part];
}

/** The hand's glint lasts at least this (s): a quick element's own motes are gone before the eye finds them. */
const HAND_SECS = 0.28;

/**
 * One mote, drawn as a dash of `streak` pixels laid back along its flight so wind, rays and shards
 * read as lines instead of loose flecks. The dash shortens for slow motes; its tail fades first.
 */
function emit(out: SpellSink, m: MoteLook, x: number, y: number, z: number, vx: number, vy: number, vz: number, sizeMul = 1, lifeMul = 1): void {
  out.mote(m, x, y, z, vx, vy, vz, sizeMul, lifeMul);
  const sp = Math.hypot(vx, vy, vz);
  const n = Math.round(m.streak * Math.min(1, sp / 6));
  if (n < 2) return;
  const gap = Math.max(0.08, m.size * sizeMul) / sp;
  for (let i = 1; i < n; i++) out.mote(m, x - vx * gap * i, y - vy * gap * i, z - vz * gap * i, vx, vy, vz, sizeMul, lifeMul * (1 - (i / n) * 0.5));
}

/**
 * Motes thrown out from a point. `upward` in the look decides the bloom: a fountain (flames,
 * splashes), a ball (frost shards) or a flat ring along the ground (dust, wind).
 */
function bloom(out: SpellSink, m: MoteLook, x: number, y: number, z: number, count: number, speed: number): void {
  const up = Math.max(-1, Math.min(1, m.upward));
  for (let i = 0; i < count; i++) {
    // Random direction on a sphere, then bent by `upward`.
    const a = Math.random() * TAU;
    let dz = Math.random() * 2 - 1;
    let h = Math.sqrt(1 - dz * dz);
    if (up > 0) {
      dz = dz * (1 - up) + up * (0.5 + Math.random() * 0.5);
      h *= 1 - up * 0.55;
    } else if (up < 0) {
      dz *= 1 + up;
      h = h * (1 + up) - up;
    }
    const s = speed * (0.35 + Math.random() * 0.65);
    emit(out, m, x, y, z, Math.cos(a) * h * s, Math.sin(a) * h * s, dz * s);
  }
}

/** The leading element's share of a mixed spell's motes; the others split the rest. */
const LEAD = 0.5;
/** Each element of the spell by itself with its share of the motes, so fire and frost show as flame and ice side by side, never as a muddy middle. */
function parts(look: SpellLook): readonly { m: MoteLook; share: number }[] {
  const list = look.parts;
  if (!list || list.length < 2) return [{ m: look.motes, share: 1 }];
  return list.map((m, i) => ({ m, share: i === 0 ? LEAD : (1 - LEAD) / (list.length - 1) }));
}
/** One of them, as often as its share. */
function anyPart(look: SpellLook): MoteLook {
  const list = look.parts;
  if (!list || list.length < 2 || Math.random() < LEAD) return list?.[0] ?? look.motes;
  return list[1 + Math.floor(Math.random() * (list.length - 1))] ?? look.motes;
}

/** A spell let go, as everyone sees it leave (x, y, z the caster's feet): its form's own bloom and what the hand throws off. `shot`: from a sprite, not a hand. */
export function spellOut(out: SpellSink, s: SpellDef, x: number, y: number, z: number, angle: number, shot = false): void {
  const d = s.delivery;
  if (d.type === 'nova') spellNova(out, s.look, x, y, z, d.radius);
  else if (d.type === 'body' || d.type === 'brand') spellWard(out, s.look, x, y, z);
  else if (d.type === 'cone') spellCone(out, s.look, x, y, z + 1.3, angle, d.range, d.width);
  if (shot) spellBurst(out, s.look, x, y, z, 0.3);
  else spellLoose(out, s.look, d.type, x, y, z, angle);
}

/** Initial speed that carries a mote `dist` metres in `secs` against its own drag. */
function reach(m: MoteLook, dist: number, secs: number): number {
  const k = m.drag;
  if (k < 0.05) return dist / secs;
  return (dist * k) / (1 - Math.exp(-k * secs));
}

/**
 * An even ring of motes rolling out from a point to `radius`, all at one speed so it stays a crisp
 * ring instead of a smear. `zs` spreads it in height; `twist` spins it one way or the other.
 */
function ring(out: SpellSink, m: MoteLook, x: number, y: number, z: number, n: number, radius: number, secs: number, zs: number, twist: number, vz: number): void {
  const s = reach(m, radius, secs);
  const off = Math.random() * TAU;
  for (let i = 0; i < n; i++) {
    const a = off + (i / n) * TAU + (Math.random() - 0.5) * (TAU / n) * 0.5;
    const c = Math.cos(a);
    const d = Math.sin(a);
    const k = s * (0.96 + Math.random() * 0.08);
    emit(out, m, x + c * 0.3, y + d * 0.3, z + (Math.random() - 0.5) * zs, c * k - d * k * twist, d * k + c * k * twist, vz);
  }
}

/** A ring standing square to the way something flies, opening to `radius` as it is left behind and carried `on` m/s along: the breath a spell blows out as it goes. */
function aimRing(out: SpellSink, m: MoteLook, x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number, radius: number, secs: number, on: number): void {
  const flat = Math.hypot(dx, dy) || 1;
  const [sx, sy] = [-dy / flat, dx / flat];
  const [ux, uy, uz] = [-dz * (dx / flat), -dz * (dy / flat), flat];
  const s = reach(m, radius, secs);
  const off = Math.random() * TAU;
  for (let i = 0; i < n; i++) {
    const a = off + (i / n) * TAU;
    const [c, d] = [Math.cos(a) * s, Math.sin(a) * s];
    emit(out, m, x + sx * Math.cos(a) * 0.08, y + sy * Math.cos(a) * 0.08, z + Math.sin(a) * 0.08, sx * c + ux * d + dx * on, sy * c + uy * d + dy * on, uz * d + dz * on, 0.8, 0.8);
  }
}

/** Where a bolt bursts. Bigger bursts throw more motes further, and wide ones send a ring rolling along the ground. */
export function spellBurst(out: SpellSink, look: SpellLook, x: number, y: number, z: number, radius: number): void {
  see(out, look, 'burst');
  const scale = Math.min(2.5, 0.6 + radius * 0.4);
  const list = parts(look);
  list.forEach(({ m, share }, i) => {
    bloom(out, m, x, y, z, Math.round(m.density * scale * share * 0.85), m.spread * (0.6 + radius * 0.3));
    // A shell of quick flecks at one speed runs ahead of the bloom, each element's a little behind the one before.
    ring(out, m, x, y, z, Math.max(5, Math.round((8 + radius * 5) * share)), radius * (0.95 - i * 0.2), m.life * 0.4, 0.4, (look.seed - 0.5) * 0.8, m.upward * 2);
    // What hangs in the air after.
    for (let k = Math.round(m.density * scale * share * 0.15); k > 0; k--) {
      const a = Math.random() * TAU;
      const d = Math.random() * radius * 0.5;
      out.mote(m, x + Math.cos(a) * d, y + Math.sin(a) * d, z + Math.random() * 0.5, Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.2, 1.1, 1.8);
    }
    // A brief bright heart where it struck.
    out.mote(m, x, y, z, 0, 0, 0, 2.6, 0.35);
  });
  const w = look.wake;
  see(out, look, 'wake');
  if (w) {
    bloom(out, w, x, y, z, Math.round(w.density * scale * 0.7), w.spread * (0.6 + radius * 0.3));
    if (radius >= 1.4) ring(out, w, x, y, z + 0.1, Math.round(10 + radius * 8), radius, w.life * 0.7, 0.15, 0, Math.max(0, w.upward));
  }
}

/**
 * A gust or wave: a sheet of motes already spread through the near part of the cone, all racing
 * out to its far edge, so the whole cone fills at once and sweeps forward. It is a cone in height
 * too, widening with distance. The wake is lifted off the ground it swept.
 */
export function spellCone(out: SpellSink, look: SpellLook, x: number, y: number, z: number, angle: number, range: number, width: number): void {
  see(out, look, 'cone');
  const half = Math.acos(Math.max(-1, Math.min(1, width)));
  const tall = Math.min(0.35, Math.tan(Math.min(half, 1.2)) * 0.4);
  for (const { m: q, share } of parts(look)) {
    const n = Math.round(q.density * 1.4 * Math.min(2, range / 6) * share);
    const t = q.life * 0.8;
    // Two in five run at one speed as the wave's crest, let go in the order the hand sweeps (right to left); the rest race after it.
    const crest = Math.round(n * 0.4);
    for (let i = 0; i < n; i++) {
      const front = i < crest;
      const across = front ? (i / Math.max(1, crest - 1)) * 2 - 1 : (Math.random() * 2 - 1) * (0.3 + Math.random() * 0.7);
      const a = angle + across * half;
      const r0 = front ? 0.6 + (1 - across) * 0.7 : 0.5 + Math.random() * range * 0.35;
      const sp = reach(q, Math.max(0.5, range - r0) * (front ? 1 : 0.6 + Math.random() * 0.3), t);
      const dz = front ? Math.sin(i * 1.9 + look.seed * 9) * tall * 0.7 : (Math.random() - 0.5) * 2 * tall;
      emit(out, q, x + Math.cos(a) * r0, y + Math.sin(a) * r0, z + dz * r0, Math.cos(a) * sp, Math.sin(a) * sp, dz * sp + q.upward * 1.5, front ? 1.15 : 1);
    }
  }
  const w = look.wake;
  see(out, look, 'wake');
  if (!w) return;
  const nw = Math.round(w.density * 1.5 * Math.min(2, range / 6));
  for (let i = 0; i < nw; i++) {
    const a = angle + (Math.random() * 2 - 1) * half;
    const d = 1 + Math.random() * range;
    const s = w.spread * (0.3 + Math.random() * 0.4);
    emit(out, w, x + Math.cos(a) * d, y + Math.sin(a) * d, z - 1.2 + Math.random() * 0.3, Math.cos(a) * s, Math.sin(a) * s, Math.max(0.1, w.upward) * (1 + Math.random() * 2), 1, 0.6 + (d / range) * 0.6);
  }
}

/**
 * A nova: a crisp ring at chest height rolling out to the edge with a slower echo inside it, a
 * shock ring of the wake along the ground, and a spout flung up from where the caster stands.
 */
export function spellNova(out: SpellSink, look: SpellLook, x: number, y: number, z: number, radius: number): void {
  see(out, look, 'nova');
  const twist = (look.seed - 0.5) * 0.9;
  // The ring rises and dips in petals, as many as the spell has strands, so it opens like a crown.
  const petals = 3 + look.strands;
  parts(look).forEach(({ m, share }, k) => {
    const n = Math.round((m.density * 1.6 + radius * 8) * share);
    const s = reach(m, radius, m.life * 0.7);
    const way = k % 2 ? -twist : twist;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + k * 0.4;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      const up = Math.cos(a * petals + look.seed * 6) * 0.9;
      const v = s * (0.97 + Math.random() * 0.06) * (1 + up * 0.05);
      emit(out, m, x + c * 0.3, y + d * 0.3, z + 0.8 + up * 0.25, c * v - d * v * way, d * v + c * v * way, m.upward + up);
    }
    ring(out, m, x, y, z + 0.6, Math.round(n * 0.45), radius * 0.6, m.life * 0.8, 0.3, -way, m.upward * 2);
    for (let i = Math.round(m.density * 0.3 * share); i > 0; i--) {
      const a = Math.random() * TAU;
      const v = 0.5 + Math.random() * 1.5;
      emit(out, m, x, y, z + 0.4, Math.cos(a) * v, Math.sin(a) * v, 2 + Math.random() * 3 + Math.max(0, m.upward) * 3, 1, 0.8);
    }
  });
  const w = look.wake;
  see(out, look, 'wake');
  if (!w) return;
  ring(out, w, x, y, z + 0.1, Math.round(w.density * 2 + radius * 6), radius * 1.05, w.life * 0.6, 0.1, 0, Math.max(0, w.upward));
}

/** A shimmer winding up around the caster in a helix and drawing in to the body. */
export function spellWard(out: SpellSink, look: SpellLook, x: number, y: number, z: number): void {
  see(out, look, 'ward');
  const list = parts(look);
  const n = Math.round(look.motes.density * 1.4);
  const dir = look.seed < 0.5 ? -1 : 1;
  const turns = 2 + look.strands * 0.5;
  for (let i = 0; i < n; i++) {
    const f = i / n;
    // Each element winds up its own strand of the helix, set evenly round (one alone winds two).
    const k = i % Math.max(2, list.length);
    const m = list[k % list.length]?.m ?? look.motes;
    const a = f * TAU * turns + (k / Math.max(2, list.length)) * TAU + (Math.random() - 0.5) * 0.3;
    const r = 0.95 - f * 0.35;
    const s = 1.4 + m.spread * 0.3;
    // Tangential plus a pull inwards: they wind around you as they close in.
    const vx = -Math.sin(a) * s * dir - Math.cos(a) * 0.9;
    const vy = Math.cos(a) * s * dir - Math.sin(a) * 0.9;
    emit(out, m, x + Math.cos(a) * r, y + Math.sin(a) * r, z + 0.1 + f * 1.8, vx, vy, 0.4 + Math.max(0, m.upward) * 0.8, 0.8, 0.7 + f * 0.4);
  }
  const w = look.wake;
  see(out, look, 'wake');
  if (w) ring(out, w, x, y, z + 0.1, Math.round(w.density * 1.5), 1.2, w.life * 0.6, 0.1, dir * 0.3, Math.max(0.2, w.upward));
}

/** Where a caster's left hand works: `ahead` and `side` (+ right) of them, `up` from the foot. */
const handOf = (x: number, y: number, z: number, angle: number, ahead: number, side: number, up: number): [number, number, number] => [x + Math.cos(angle) * ahead - Math.sin(angle) * side, y + Math.sin(angle) * ahead + Math.cos(angle) * side, z + up];

/** A puff at the caster's hand (a rune drawn). */
export function spellHand(out: SpellSink, look: SpellLook, x: number, y: number, z: number, angle: number): void {
  see(out, look, 'hand');
  const [hx, hy, hz] = handOf(x, y, z, angle, 0.55, -0.15, 1.35);
  const n = Math.max(3, Math.round(look.motes.density * 0.2));
  for (let i = 0; i < n; i++) {
    const m = anyPart(look);
    const a = angle + (Math.random() - 0.5) * 1.6;
    const s = 0.5 + Math.random() * 1.5;
    emit(out, m, hx, hy, hz, Math.cos(a) * s, Math.sin(a) * s, (Math.random() - 0.3) * 1.2, 0.6, Math.max(0.4, HAND_SECS / m.life));
  }
}

/** A spell leaving the hand the way its form throws it: rings blown out behind a bolt or beam, a sprite spun upward, a glyph slapped down, a brand struck off the blade. */
export function spellLoose(out: SpellSink, look: SpellLook, form: DeliveryType, x: number, y: number, z: number, angle: number): void {
  spellHand(out, look, x, y, z, angle);
  see(out, look, 'hand');
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  for (const { m, share } of parts(look)) {
    const n = Math.max(6, Math.round((8 + m.density * 0.3) * share));
    const life = Math.max(0.5, HAND_SECS / m.life);
    if (form === 'bolt' || form === 'beam') {
      const [hx, hy, hz] = handOf(x, y, z, angle, 0.7, 0, 1.4);
      aimRing(out, m, hx, hy, hz, dx, dy, 0, n, form === 'bolt' ? 0.55 : 0.35, 0.25, form === 'bolt' ? 2.5 : 6);
      if (form === 'beam') aimRing(out, m, hx + dx * 0.8, hy + dy * 0.8, hz, dx, dy, 0, n, 0.22, 0.25, 9);
    } else if (form === 'sprite') {
      const [hx, hy, hz] = handOf(x, y, z, angle, 0.6, -0.15, 1.5);
      for (let i = 0; i < n * 2; i++) {
        const a = (i / n) * TAU;
        emit(out, m, hx + Math.cos(a) * 0.12, hy + Math.sin(a) * 0.12, hz + i * 0.02, -Math.sin(a) * 1.4, Math.cos(a) * 1.4, 1.5 + (i / n) * 1.5, 0.7, life);
      }
    } else if (form === 'glyph') {
      const [hx, hy, hz] = handOf(x, y, z, angle, 0.8, 0, 1.1);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        emit(out, m, hx + Math.cos(a) * 0.3, hy + Math.sin(a) * 0.3, hz, dx * 2 + Math.cos(a) * 0.6, dy * 2 + Math.sin(a) * 0.6, -2.2, 0.8, life);
      }
    } else if (form === 'brand') {
      for (let i = 0; i < n * 2; i++) {
        const f = i / (n * 2);
        const a = f * TAU * 2.5;
        const [hx, hy, hz] = handOf(x, y, z, angle, 0.5 + f * 0.5, 0.25, 0.9 + f * 1);
        emit(out, m, hx, hy, hz, Math.cos(a) * 1.3, Math.sin(a) * 1.3, 0.8 + f * 2, 0.7, life);
      }
    }
  }
}

/**
 * A spell gathering (`ready` 0..1): each element drawn in out of the air round the caster along its form's own ring
 * (content/castGestures.ts), closing and quickening as it readies; `lit` thickens it for a moment as each rune is spoken.
 */
export function spellGather(out: SpellSink, look: SpellLook, g: CastGather, x: number, y: number, z: number, angle: number, ready: number, lit: number, dt: number): void {
  see(out, look, 'gather');
  const [cx, cy, cz] = handOf(x, y, z, angle, g.ahead, g.side, g.up);
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const way = look.seed < 0.5 ? -1 : 1;
  const r = g.from + (g.to - g.from) * ready;
  let k = (14 + look.motes.density * 0.7 * (0.5 + Math.min(2, g.from) * 0.5)) * dt * (0.6 + ready) * (1 + lit * 2.5);
  for (; k > 0; k--) {
    if (k < 1 && Math.random() > k) break;
    const m = anyPart(look);
    const arms = 1 + look.strands;
    const a = way * (out.clock * g.turns * (0.8 + ready * 1.4) * 2 + Math.floor(Math.random() * arms) / arms) * TAU + (Math.random() - 0.5) * 0.35;
    const [c, s] = [Math.cos(a) * r, Math.sin(a) * r];
    const life = 0.35;
    // Round it goes, and in to the middle by the time it dies.
    const [vc, vs] = [(-Math.sin(a) * way * 1.2 * g.turns - Math.cos(a)) * (r / life) * 0.7, (Math.cos(a) * way * 1.2 * g.turns - Math.sin(a)) * (r / life) * 0.7];
    const lm = Math.max(0.25, life / m.life);
    if (g.face === 'up') out.mote(m, cx + c, cy + s, cz + (Math.random() - 0.5) * 0.12 * g.long, vc, vs, 0.3 + ready * 0.6, 0.8, lm);
    else out.mote(m, cx - dy * c + dx * (Math.random() - 0.5) * 0.12 * g.long, cy + dx * c + dy * (Math.random() - 0.5) * 0.12 * g.long, cz + s, -dy * vc, dx * vc, vs, 0.8, lm);
  }
}

/**
 * A bolt in flight: a bright body, strands twisting around its path (count, speed and turn
 * direction come from the look and its seed), loose motes shed behind and the wake trailing.
 */
export function spellTrail(out: SpellSink, look: SpellLook, id: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, dt: number): void {
  const m = look.motes;
  see(out, look, 'body');
  // The body: a short-lived mote right on the bolt every frame, each element's in turn, swelling and shrinking as it flies.
  const list = parts(look);
  const now = list[Math.floor(out.clock * 24 + id) % list.length]?.m ?? m;
  out.mote(now, x, y, z, 0, 0, 0, 2.1 + Math.sin(out.clock * (14 + look.seed * 10) + id) * 0.45, 0.15);
  const sp = Math.hypot(vx, vy, vz) || 1;
  // A frame perpendicular to the flight path for the strands.
  const hl = Math.hypot(vx, vy) || 1;
  const sx = -vy / hl;
  const sy = vx / hl;
  const n = look.strands;
  see(out, look, 'strand');
  if (n > 0) {
    const turn = (look.seed < 0.5 ? -1 : 1) * (7 + look.seed * 8 + m.swirl * 4);
    for (let k = 0; k < n; k++) {
      const p = list[k % list.length]?.m ?? m;
      // Strands breathe in and out as they turn; a jittery element's leap about.
      const rad = (0.1 + p.size * 0.6) * (1 + 0.35 * Math.sin(out.clock * 9 + k * 2.1)) * (1 + (Math.random() - 0.5) * Math.min(1.4, p.jitter * 0.25));
      const ph = out.clock * turn + (k / n) * TAU + id * 0.7;
      const c = Math.cos(ph) * rad;
      const s = Math.sin(ph) * rad;
      out.mote(p, x + sx * c, y + sy * c, z + s, -vx * 0.05, -vy * 0.05, -vz * 0.05, 0.6, 0.45);
    }
  }
  see(out, look, 'shed');
  // Loose motes shed behind, more for dense looks and faster bolts.
  let shed = m.density * dt * (2 + sp * 0.08);
  while (shed > 0) {
    if (shed < 1 && Math.random() > shed) break;
    shed -= 1;
    const p = anyPart(look);
    const j = p.spread * 0.25;
    emit(out, p, x - vx * dt * Math.random(), y - vy * dt * Math.random(), z - vz * dt * Math.random(), -vx * 0.08 + (Math.random() - 0.5) * j, -vy * 0.08 + (Math.random() - 0.5) * j, (Math.random() - 0.5) * j, 0.8, 0.6);
  }
  const w = look.wake;
  see(out, look, 'wake');
  if (w && Math.random() < w.density * dt * 1.5) out.mote(w, x, y, z, -vx * 0.03, -vy * 0.03, 0, 0.6, 0.6);
}

/**
 * A beam: motes strung along the line from hand to target, kinked sideways by the look's jitter
 * (lightning forks into a jagged crack, fire stays a straight lance), flung out a little as it fades.
 */
export function spellBeam(out: SpellSink, look: SpellLook, x: number, y: number, z: number, tx: number, ty: number, tz: number): void {
  const m = look.motes;
  see(out, look, 'beam');
  const len = Math.hypot(tx - x, ty - y, tz - z);
  const n = Math.max(4, Math.round(len * 5));
  const kink = Math.min(0.5, m.jitter * 0.06 + 0.03);
  let ox = 0;
  let oy = 0;
  let oz = 0;
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    // A random walk sideways, pulled back to the line at both ends.
    ox = (ox + (Math.random() - 0.5) * kink) * (1 - f * f * 0.5);
    oy = (oy + (Math.random() - 0.5) * kink) * (1 - f * f * 0.5);
    oz = (oz + (Math.random() - 0.5) * kink) * (1 - f * f * 0.5);
    const s = m.spread * 0.15;
    const p = i % 2 ? anyPart(look) : m;
    out.mote(p, x + (tx - x) * f + ox, y + (ty - y) * f + oy, z + (tz - z) * f + oz, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.3) * s, 1.1, 0.5);
  }
  // Strands wound tightly round it, and a ring blown open where it holds on.
  if (len > 0.5) {
    const [dx, dy, dz] = [(tx - x) / len, (ty - y) / len, (tz - z) / len];
    const flat = Math.hypot(dx, dy) || 1;
    const list = parts(look);
    const arms = Math.min(3, look.strands);
    for (let i = 0; i < n && arms; i++) {
      const f = i / n;
      const a = f * len * 2.2 * (look.seed < 0.5 ? -1 : 1) + ((i % arms) / arms) * TAU;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      const p = list[(i % arms) % list.length]?.m ?? m;
      const [ex, ey, ez] = [(-dy / flat) * c - dz * (dx / flat) * d, (dx / flat) * c - dz * (dy / flat) * d, flat * d];
      out.mote(p, x + (tx - x) * f + ex * 0.16, y + (ty - y) * f + ey * 0.16, z + (tz - z) * f + ez * 0.16, ex * 1.1, ey * 1.1, ez * 1.1, 0.7, 0.55);
    }
    for (const { m: p, share } of list) aimRing(out, p, tx - dx * 0.1, ty - dy * 0.1, tz - dz * 0.1, dx, dy, dz, Math.max(5, Math.round(14 * share)), 0.7, 0.3, -1.5);
  }
  const w = look.wake;
  see(out, look, 'wake');
  if (w) for (let i = 0; i < n / 3; i++) {
    const f = Math.random();
    out.mote(w, x + (tx - x) * f, y + (ty - y) * f, z + (tz - z) * f, 0, 0, 0.2, 1, 0.8);
  }
}

/** A spell soaked into a body or a held weapon: a few motes rising off it each frame. */
export function spellGlow(out: SpellSink, look: SpellLook, x: number, y: number, z: number, radius: number, height: number, dt: number): void {
  see(out, look, 'glow');
  let k = look.motes.density * dt * 0.6;
  while (k > 0) {
    if (k < 1 && Math.random() > k) break;
    k -= 1;
    const a = Math.random() * TAU;
    const m = anyPart(look);
    emit(out, m, x + Math.cos(a) * radius, y + Math.sin(a) * radius, z + Math.random() * height, Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.4 + Math.max(0, m.upward), 0.7, 0.7);
  }
}
