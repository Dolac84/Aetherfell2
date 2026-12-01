/**
 * The snapshot stream's wire format: keyframes and deltas. The host keeps the JSON of what it last sent each
 * friend, so an update names only the entities that changed; the guest rebuilds the picture and says whether the
 * update fitted. Everything here arrives from another computer, so `cleanWire` checks it like any other message.
 */
import type { Entity, EntitySnapshot, SnapWire, WeatherState } from '../types';

/** How many updates between whole pictures. At 10 a second this is one every 3 s; a delta is one packet. */
const KEYFRAME_EVERY = 30;

/** Most entities one update may name (a whole picture of things in reach is far under this). */
const MAX_WIRE_ITEMS = 4096;
/** Longest one entity's text may be; anything larger is not a thing (a peer trying to make us allocate). */
const MAX_ENTITY_TEXT = 8192;

/**
 * Host side, per friend: turns each snapshot into wire text. Keeps the JSON of every entity it last sent, so a
 * delta names only what actually changed — a rock that has not moved is not re-sent ten times a second — and a
 * keyframe (the whole picture) is sent when the guest asks for one or after every `KEYFRAME_EVERY` updates, so a
 * delta can never build on something the guest never had.
 */
export class SnapSender {
  private sent = new Map<number, string>();
  /** The tick of the picture this friend holds, or -1 when they hold none. */
  private heldTick = -1;
  private sinceKey = 0;

  /** Forget everything: the next update is a keyframe. Used when a friend joins or asks to be resynced. */
  reset(): void {
    this.sent.clear();
    this.heldTick = -1;
    this.sinceKey = 0;
  }

  /**
   * The wire form for one friend's snapshot. Returns a keyframe when this friend has no picture to build on, when
   * `force` is set (the guest found itself stale), or every `KEYFRAME_EVERY` updates; otherwise a delta.
   */
  wire(snap: EntitySnapshot, force = false): SnapWire {
    const fresh = new Map<number, string>();
    const up: string[] = [];
    for (const e of snap.entities) {
      const text = JSON.stringify(e);
      fresh.set(e.id, text);
      if (this.sent.get(e.id) !== text) up.push(text);
    }
    const gone: number[] = [];
    for (const id of this.sent.keys()) if (!fresh.has(id)) gone.push(id);
    const from = this.heldTick;
    this.sent = fresh;
    this.heldTick = snap.tick;
    const keyframe = force || from < 0 || this.sinceKey >= KEYFRAME_EVERY;
    this.sinceKey = keyframe ? 0 : this.sinceKey + 1;
    const common = { tick: snap.tick, weather: snap.weather, players: snap.players };
    if (keyframe) return { t: 'snap', entities: [...fresh.values()], ...common };
    return { t: 'snapd', from, up, gone, ...common };
  }
}

/**
 * Guest side: rebuilds the picture from keyframes and deltas.
 *  - 'ok': the picture is good and newer than what we held.
 *  - 'stale': an older update that arrived late (the fast road may reorder); ignore it, nothing is broken.
 *  - 'lost': a delta that does not build on what we hold; ask the host for a whole picture.
 */
export type SnapRead = 'ok' | 'stale' | 'lost';

export class SnapReceiver {
  private held = new Map<number, Entity>();
  private tick = -1;

  reset(): void {
    this.held.clear();
    this.tick = -1;
  }

  /** Applies one wire update; `out` receives the picture when the result is 'ok'. */
  read(wire: SnapWire, out: { snap: EntitySnapshot | null }): SnapRead {
    if (wire.tick <= this.tick) return 'stale';
    if (wire.t === 'snap') {
      this.held.clear();
      for (const text of wire.entities) {
        const e = parseEntity(text);
        if (e) this.held.set(e.id, e);
      }
    } else {
      if (wire.from !== this.tick) return 'lost';
      for (const text of wire.up) {
        const e = parseEntity(text);
        if (e) this.held.set(e.id, e);
      }
      for (const id of wire.gone) this.held.delete(id);
    }
    this.tick = wire.tick;
    out.snap = { tick: wire.tick, entities: [...this.held.values()], weather: wire.weather, players: wire.players };
    return 'ok';
  }
}

/**
 * A wire update from the host, cleaned like any other message from another computer: numbers that are numbers,
 * strings that are strings, arrays capped so a peer cannot hand the guest a mountain of text to parse. Returns
 * null for anything that is not a usable update.
 */
export function cleanWire(v: unknown): SnapWire | null {
  if (typeof v !== 'object' || v === null) return null;
  const w = v as Record<string, unknown>;
  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  if (!num(w.tick)) return null;
  const weather = typeof w.weather === 'object' && w.weather !== null ? (w.weather as WeatherState) : null;
  if (!weather) return null;
  const players = typeof w.players === 'object' && w.players !== null && !Array.isArray(w.players) ? (w.players as Record<string, number>) : {};
  const texts = (x: unknown): string[] | null => (Array.isArray(x) && x.length <= MAX_WIRE_ITEMS && x.every((s) => typeof s === 'string' && s.length <= MAX_ENTITY_TEXT) ? (x as string[]) : null);
  if (w.t === 'snap') {
    const entities = texts(w.entities);
    return entities ? { t: 'snap', tick: w.tick, entities, weather, players } : null;
  }
  if (w.t === 'snapd') {
    if (!num(w.from)) return null;
    const up = texts(w.up);
    const gone = Array.isArray(w.gone) && w.gone.length <= MAX_WIRE_ITEMS && w.gone.every(num) ? (w.gone as number[]) : null;
    return up && gone ? { t: 'snapd', from: w.from, tick: w.tick, up, gone, weather, players } : null;
  }
  return null;
}

/** One entity's JSON from the wire, or null when it is not an object with a numeric id. */
function parseEntity(text: string): Entity | null {
  try {
    const v = JSON.parse(text) as unknown;
    if (typeof v !== 'object' || v === null || typeof (v as { id?: unknown }).id !== 'number') return null;
    return v as Entity;
  } catch {
    return null;
  }
}
