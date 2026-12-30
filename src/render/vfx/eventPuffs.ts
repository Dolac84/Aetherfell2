// Small puffs of the one particle system when something happens: the rows of content/effects.ts EVENT_PUFFS, played at the event
import { type BurstDef, GROUND_Z, type EventPuffDef, type ReadonlyTiles, type SimEvent, type SimState, type ThingId } from '../../types';
import { CONTENT, thingDef } from '../../content';
import { EVENT_PUFFS, PUFF_RANGE } from '../../content/effects';
import { fx } from './particleKinds';

/** Where the motes go: one mote of a burst, moving as given (vfx/particles.ts). */
export interface PuffSink {
  one(d: BurstDef, x: number, y: number, z: number, vx: number, vy: number, vz: number, lifeMul?: number, sizeMul?: number): void;
}

const ROWS = new Map<SimEvent['type'], EventPuffDef[]>();
for (const r of EVENT_PUFFS) {
  const list = ROWS.get(r.on);
  if (list) list.push(r);
  else ROWS.set(r.on, [r]);
}

/** A burst in the colour of what a thing sheds. */
function inLight(d: BurstDef, thing: ThingId): BurstDef {
  const l = thingDef(CONTENT, thing).light;
  if (!l) return d;
  const top = Math.max(l.r, l.g, l.b, 0.01);
  const colour = [l.r, l.g, l.b].reduce((n, c) => n * 256 + Math.round((c / top) * 255), 0);
  return { ...d, colour, colourTo: colour };
}

/** Play every row for this event near the eye. Reads only the event and what guests already have: nothing new is sent. */
export function eventPuffs(out: PuffSink, e: SimEvent, state: SimState, tiles: ReadonlyTiles | null, eyeX: number, eyeY: number): void {
  const rows = ROWS.get(e.type);
  if (!rows) return;
  const ev = e as { act?: string; thing?: ThingId; x?: number; y?: number; z?: number; entity?: number; player?: number };
  const id = ev.entity ?? ev.player;
  const who = id !== undefined ? state.entities.get(id) : undefined;
  for (const r of rows) {
    if (r.acts && !r.acts.includes(ev.act ?? '')) continue;
    if (r.where && !Object.entries(r.where).every(([k, v]) => (e as unknown as Readonly<Record<string, unknown>>)[k] === v)) continue;
    if (r.chance !== undefined && Math.random() >= r.chance) continue;
    let x = ev.x ?? who?.pos.x;
    let y = ev.y ?? who?.pos.y;
    if (x === undefined || y === undefined) continue;
    if (r.tile) {
      x += 0.5;
      y += 0.5;
    }
    let base = ev.z !== undefined && ev.z !== GROUND_Z ? ev.z : who ? who.z : (tiles?.ground(x, y) ?? 0);
    if (r.hand !== undefined && who) {
      x = who.pos.x + Math.cos(who.angle) * r.hand;
      y = who.pos.y + Math.sin(who.angle) * r.hand;
      base = who.z;
    }
    if (Math.hypot(x - eyeX, y - eyeY) > PUFF_RANGE) continue;
    const d = r.lit && ev.thing !== undefined ? inLight(fx(r.burst), ev.thing) : fx(r.burst);
    // No two puffs alike: how many, how hard and how big each mote is.
    const n = Math.max(1, Math.round(d.count * (r.count ?? 1) * (0.7 + Math.random() * 0.6)));
    const speed = d.speed * (r.speed ?? 1) * (0.8 + Math.random() * 0.4);
    const w = r.spread ?? 0;
    const h = r.tall ?? 0;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      const px = x + (Math.random() - 0.5) * w;
      const py = y + (Math.random() - 0.5) * w;
      const pz = base + r.z + Math.random() * h;
      out.one(d, px, py, pz, Math.cos(a) * s, Math.sin(a) * s, Math.random() * speed, 0.6 + Math.random() * 0.6, 0.7 + Math.random() * 0.6);
    }
  }
}
