// How a thing travels to friends: its fields as JSON (for the host to tell what changed) and patches laid back on (guest)
import { deflateSync, strToU8 } from 'fflate';
import type { Entity, ThingPatch, WireThing } from '../types';
import { asSent } from './riders';

/**
 * A thing as last sent, kept as JSON so the host can tell at a glance whether it changed (same text = same thing)
 * and, when it did, which fields. Object fields (actor, ai…) are compared one level deeper, so a creature whose
 * brain counts down to its next thought sends that one number, not its whole brain.
 */
export interface ThingRec {
  id: number;
  json: string;
  top: Map<string, string>;
  inner: Map<string, Map<string, string>>;
}

/** Fields a friend never needs: they redraw from `pos`, and `age` (one more each tick) travels as the tick it was born. */
const SKIP = new Set(['seen', 'prev', 'prevZ', 'age']);
/**
 * A creature's working notes (when it next thinks, how long it has pressed on a wall, the way it is walking, who it
 * flies with): only its own host's brain reads them, and some change every tick, so a friend is never sent them.
 * What a friend's game does read (`mode`, `target`, `doing`, `likes`, `feels`, `news`, …) still goes.
 */
const BRAIN_NOTES = new Set(['think', 'stuck', 'held', 'balk', 'path', 'aim', 'flock', 'startled', 'heard', 'aware', 'trail', 'perch', 'side', 'shut', 'yaw', 'speaks', 'asked', 'lurk', 'filch', 'temper']);
/** A hand's working notes on the way across its deck (sim/ai/deckWay.ts): only the host's brain reads them. */
const CREW_NOTES = new Set(['via', 'gain']);
// A rising kit's cells to come: friends see them as they are laid in the 3D layer.
const skipsInner = (k: string, k2: string): boolean => (k === 'ai' && BRAIN_NOTES.has(k2)) || (k === 'crew' && CREW_NOTES.has(k2)) || (k === 'actor' && k2 === 'raising');

/** `ai` without its working notes (the same object when it has none). */
function brainForFriends(ai: unknown, notes = BRAIN_NOTES): unknown {
  if (!plainObject(ai)) return ai;
  let out: Record<string, unknown> | null = null;
  for (const k of notes) if (ai[k] !== undefined) (out ??= { ...ai })[k] = undefined;
  return out ?? ai;
}

function plainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** No crafts: things aboard are told as they are. Give the world's things (`crafts`) to send them by their place aboard. */
const NONE: ReadonlyMap<number, Entity> = new Map();

/** The thing as it would be sent, as one JSON text: the cheap way to tell whether it changed (`recordThing` gives the same text). */
export function thingJson(thing: Entity, tick: number, crafts: ReadonlyMap<number, Entity> = NONE): string {
  const e = asSent(thing, crafts);
  return JSON.stringify({ ...e, prev: undefined, prevZ: undefined, age: undefined, ai: brainForFriends(e.ai), crew: brainForFriends(e.crew, CREW_NOTES), born: tick - e.age });
}

/** Records a thing as it is now (`tick` = the host's tick, to turn its age into the tick it was born). */
export function recordThing(thing: Entity, tick: number, crafts: ReadonlyMap<number, Entity> = NONE): ThingRec {
  const e = asSent(thing, crafts);
  const top = new Map<string, string>();
  const inner = new Map<string, Map<string, string>>();
  const fields: Record<string, unknown> = e as unknown as Record<string, unknown>;
  const parts: string[] = [];
  for (const k of Object.keys(fields)) {
    if (SKIP.has(k)) continue;
    const v = fields[k];
    let s: string | undefined;
    if (plainObject(v)) {
      const subs = new Map<string, string>();
      const inParts: string[] = [];
      for (const k2 of Object.keys(v)) {
        if (skipsInner(k, k2)) continue;
        const s2 = JSON.stringify(v[k2]);
        if (s2 === undefined) continue;
        subs.set(k2, s2);
        inParts.push(`${JSON.stringify(k2)}:${s2}`);
      }
      inner.set(k, subs);
      s = `{${inParts.join(',')}}`;
    } else s = JSON.stringify(v);
    if (s === undefined) continue;
    top.set(k, s);
    parts.push(`${JSON.stringify(k)}:${s}`);
  }
  const born = String(tick - e.age);
  top.set('born', born);
  parts.push(`"born":${born}`);
  return { id: e.id, json: `{${parts.join(',')}}`, top, inner };
}

/**
 * What turns `was` into `now`, as the JSON of a ThingPatch, or null when sending the whole thing is no longer.
 * Changed fields are set (`"actor.hp"` sets one field of an object field); fields that went away are dropped.
 */
export function patchJson(was: ThingRec, now: ThingRec): string | null {
  const set: string[] = [];
  const drop: string[] = [];
  for (const [k, s] of now.top) {
    const old = was.top.get(k);
    if (old === s) continue;
    const a = was.inner.get(k);
    const b = now.inner.get(k);
    if (old === undefined || !a || !b) {
      set.push(`${JSON.stringify(k)}:${s}`);
      continue;
    }
    for (const [k2, s2] of b) if (a.get(k2) !== s2) set.push(`${JSON.stringify(`${k}.${k2}`)}:${s2}`);
    for (const k2 of a.keys()) if (!b.has(k2)) drop.push(JSON.stringify(`${k}.${k2}`));
  }
  for (const k of was.top.keys()) if (!now.top.has(k)) drop.push(JSON.stringify(k));
  const json = `[${now.id},{${set.join(',')}}${drop.length ? `,[${drop.join(',')}]` : ''}]`;
  return json.length < now.json.length ? json : null;
}

/** Guest: `was` with a patch laid on, as a new thing; `was` and what it holds are left as they were (older updates build on them). */
export function applyPatch(was: WireThing, set: ThingPatch[1], drop: ThingPatch[2]): WireThing {
  const out: Record<string, unknown> = { ...(was as unknown as Record<string, unknown>) };
  const copied = new Set<string>();
  const holder = (k: string): Record<string, unknown> | null => {
    const v = out[k];
    if (!plainObject(v)) return null;
    if (copied.has(k)) return v;
    const c = { ...v };
    out[k] = c;
    copied.add(k);
    return c;
  };
  for (const [path, v] of Object.entries(set)) {
    const i = path.indexOf('.');
    if (i < 0) out[path] = v;
    else {
      const h = holder(path.slice(0, i));
      if (h) h[path.slice(i + 1)] = v;
    }
  }
  for (const path of drop ?? []) {
    const i = path.indexOf('.');
    if (i < 0) delete out[path];
    else delete holder(path.slice(0, i))?.[path.slice(i + 1)];
  }
  return out as unknown as WireThing;
}

/** Guest: a live thing of our own made from one as sent (a deep copy, so the sent one stays as it was). */
export function thingFrom(w: WireThing, tick: number): Entity {
  const { born, ...rest } = structuredClone(w);
  const e = rest as unknown as Entity;
  e.age = tick - born;
  e.prev = { x: e.pos.x, y: e.pos.y };
  e.prevZ = e.z;
  return e;
}

/** A message already written as JSON, squeezed like packFast. */
export function packJson(json: string): Uint8Array {
  return deflateSync(strToU8(json), { level: 1 });
}
