// What a guest draws of things it does not foresee: the host's last few updates, played back a little behind on the host's own clock
import type { ChargeState, Entity, SimEvent, SimState, SwingState } from '../types';
import { TICK_DT } from '../types';

const TICK_MS = TICK_DT * 1000;
/** Updates kept to draw between (about a second). */
const KEEP = 12;
/** A step bigger than this (metres) between two updates is a leap (a respawn, a door to elsewhere): drawn at once. */
const LEAP = 4;
/** Most the picture runs faster or slower than the clock while it finds its place, and how far off (ticks) it gives up and leaps. */
const PACE = 0.2;
const LOST = 30;
/** Ticks past the newest update things may still be drawn moving on, when updates stop for a moment. */
const COAST = 2;

interface Sample {
  x: number;
  y: number;
  z: number;
  angle: number;
  tilt: readonly [number, number] | undefined;
  swing: SwingState | null;
  charge: ChargeState | null;
}

interface Frame {
  tick: number;
  at: Map<number, Sample>;
}

export class Timeline {
  private frames: Frame[] = [];
  /** The host's tick less ours (in ticks of the real clock), by each of the last updates: the most of them is the best known. */
  private leads: number[] = [];
  /** The tick drawn last and when (ms): the picture runs on from it, a little faster or slower to where it should be, never in leaps. */
  private head: { tick: number; now: number } | null = null;
  /** How unevenly updates arrive (ticks), smoothed. */
  private wobble = 0;
  private lastArrive: { tick: number; now: number } | null = null;
  private waiting: { due: number; ev: SimEvent }[] = [];

  reset(): void {
    this.frames = [];
    this.leads = [];
    this.head = null;
    this.wobble = 0;
    this.lastArrive = null;
    this.waiting = [];
  }

  /** A host update arrived at `now` (ms): learn the host's clock from it and keep where everything was. */
  heard(tick: number, entities: Iterable<Entity>, now: number): void {
    this.leads.push(tick - now / TICK_MS);
    if (this.leads.length > KEEP) this.leads.shift();
    if (this.lastArrive) {
      const late = Math.abs((now - this.lastArrive.now) / TICK_MS - (tick - this.lastArrive.tick));
      this.wobble += (Math.min(10, late) - this.wobble) * 0.1;
    }
    this.lastArrive = { tick, now };
    const at = new Map<number, Sample>();
    for (const e of entities) {
      const a = e.actor;
      at.set(e.id, { x: e.pos.x, y: e.pos.y, z: e.z, angle: e.angle, tilt: e.craft?.tilt, swing: a?.swing ? { ...a.swing } : null, charge: a?.charge ? { ...a.charge } : null });
    }
    this.frames.push({ tick, at });
    if (this.frames.length > KEEP) this.frames.shift();
  }

  /** The host tick drawn now: about `behind` ticks (more on a wobbly line) back from where the host is by now. */
  drawnTick(now: number, behind: number): number {
    const newest = this.frames[this.frames.length - 1];
    if (!newest) return 0;
    const want = now / TICK_MS + Math.max(...this.leads) - behind - this.wobble * 1.5;
    const h = this.head;
    let t = want;
    if (h && Math.abs(want - h.tick) < LOST) {
      const ran = Math.max(0, (now - h.now) / TICK_MS);
      t = h.tick + ran * (1 + Math.max(-PACE, Math.min(PACE, (want - h.tick - ran) * 0.1)));
    }
    t = Math.max(this.frames[0]?.tick ?? newest.tick, Math.min(newest.tick + COAST, t));
    this.head = { tick: t, now: Math.max(now, h?.now ?? now) };
    return t;
  }

  /** Places everything `skip` does not exclude where the host had it at the drawn tick, its blows and wind-ups timed to it. */
  present(state: SimState, now: number, behind: number, skip: (e: Entity) => boolean): void {
    const n = this.frames.length;
    if (n === 0) return;
    const t = this.drawnTick(now, behind);
    let i = n - 1;
    while (i > 0 && (this.frames[i]?.tick ?? 0) > t) i--;
    const a = this.frames[i];
    const b = this.frames[Math.min(n - 1, i + 1)];
    if (!a || !b) return;
    const span = b.tick - a.tick;
    // Past the newest update, things keep the pace they had into it, for a moment (COAST).
    const before = span > 0 ? a : this.frames[i - 1];
    const u = span > 0 ? (t - a.tick) / span : before ? (t - before.tick) / Math.max(1, a.tick - before.tick) : 0;
    const from = span > 0 ? a : (before ?? a);
    for (const e of state.entities.values()) {
      if (skip(e)) continue;
      const sa = from.at.get(e.id);
      const sb = (span > 0 ? b : a).at.get(e.id);
      const s0 = sa ?? sb;
      const s1 = sb ?? sa;
      if (!s0 || !s1) continue;
      const leap = Math.hypot(s1.x - s0.x, s1.y - s0.y) > LEAP || Math.abs(s1.z - s0.z) > LEAP;
      const k = leap ? 1 : u;
      e.pos.x = s0.x + (s1.x - s0.x) * k;
      e.pos.y = s0.y + (s1.y - s0.y) * k;
      e.z = s0.z + (s1.z - s0.z) * k;
      const da = Math.atan2(Math.sin(s1.angle - s0.angle), Math.cos(s1.angle - s0.angle));
      e.angle = s0.angle + da * Math.min(1, k);
      e.prev.x = e.pos.x;
      e.prev.y = e.pos.y;
      e.prevZ = e.z;
      if (e.craft) {
        e.craft.prevYaw = e.angle;
        const [t0, t1] = [s0.tilt ?? s1.tilt, s1.tilt];
        if (t0 && t1) e.craft.wasTilt = e.craft.tilt = [t0[0] + (t1[0] - t0[0]) * Math.min(1, k), t0[1] + (t1[1] - t0[1]) * Math.min(1, k)];
      }
      const act = e.actor;
      if (!act) continue;
      // A blow's own clock runs on between updates (one tick a tick), so its pictures come at the pace the host plays them:
      // the newer update's blow timed back to now, else the older one's timed on.
      const t0 = sa ? from.tick : (span > 0 ? b : a).tick;
      const t1 = sb ? (span > 0 ? b : a).tick : t0;
      act.swing = timed(s1.swing, t - t1) ?? timed(s0.swing, t - t0);
      act.charge = act.swing ? null : (timed(s1.charge, t - t1) ?? timed(s0.charge, t - t0));
    }
  }

  /** Others' events wait until the moment they belong to is drawn, so a blow is heard as it is seen. */
  later(ev: SimEvent, now: number, behind: number): void {
    const newest = this.frames[this.frames.length - 1];
    const host = this.leads.length ? now / TICK_MS + Math.max(...this.leads) : 0;
    const lag = this.head && newest ? Math.max(0, Math.min(host, newest.tick + COAST) - this.head.tick) : behind + this.wobble * 1.5;
    this.waiting.push({ due: Math.max(now + lag * TICK_MS, this.waiting[this.waiting.length - 1]?.due ?? 0), ev });
  }

  due(now: number): SimEvent[] {
    if (this.waiting.length === 0 || (this.waiting[0]?.due ?? Infinity) > now) return [];
    const out: SimEvent[] = [];
    while (this.waiting[0] && this.waiting[0].due <= now) {
      const w = this.waiting.shift();
      if (w) out.push(w.ev);
    }
    return out;
  }
}

/** A blow or wind-up `run` ticks on from when it was seen (back when negative); null if it had not begun or is over by then. */
function timed<T extends { t: number; recover?: number; hold?: number }>(m: T | null, run: number): T | null {
  if (!m) return null;
  const t = m.t + run;
  if (t < 0 || (m.recover !== undefined && t >= m.recover)) return null;
  return { ...m, t: m.hold ? Math.min(m.hold, t) : t };
}
