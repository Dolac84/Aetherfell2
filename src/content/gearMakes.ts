// How a piece of gear was made (blade length, guard shape, helm cut): worked out from the make number in its id
import type { DamageKind, Effect, GearMakeDef, GearStatKey, GearTables, Vec3 } from '../types';

/** What a make adds up to: stat multipliers, picture pieces, features, stretched pieces and words for the name. */
export interface Made {
  stats: Partial<Record<GearStatKey, number>>;
  parts: string[];
  features: string[];
  grow: Record<string, Vec3>;
  words: string[];
  kind?: DamageKind;
  effects: Effect[];
}

/** 0..1 from the make number and the dial's place: the same make always comes out the same. */
function roll(make: number, dial: number, k: number): number {
  let h = Math.imul(make, 374761393) ^ Math.imul(dial + 1, 668265263) ^ Math.imul(k + 7, 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The make of form `form` numbered `make` (0 = plain: every dial at its middle or first option). */
export function makeOf(t: GearTables, form: string, make: number): Made {
  const out: Made = { stats: {}, parts: [...(t.forms[form]?.parts ?? [])], features: [], grow: { ...t.forms[form]?.grow }, words: [], effects: [] };
  if (!make) return out;
  const mul = (stats: Partial<Record<GearStatKey, number>> | undefined, v: (k: number) => number): void => {
    for (const [s, k] of Object.entries(stats ?? {}) as [GearStatKey, number][]) out.stats[s] = (out.stats[s] ?? 1) * v(k);
  };
  Object.entries(t.makes).forEach(([, m], i) => {
    if (!m.forms.includes(form)) return;
    if (m.scale) {
      // Two rolls summed: most pieces are near the middle, the very long or short are rare.
      const v = scaleOf(make, i);
      mul(m.scale.stats, (k) => 1 + v * k);
      for (const [p, g] of Object.entries(m.scale.grow ?? {})) {
        const o = out.grow[p] ?? [1, 1, 1];
        out.grow[p] = [o[0] * (1 + v * g[0]), o[1] * (1 + v * g[1]), o[2] * (1 + v * g[2])];
      }
      if (m.scale.words && Math.abs(v) > 0.55) out.words.push(m.scale.words[v < 0 ? 0 : 1]);
    }
    if (m.pick) {
      const key = pickOf(m, make, i);
      const o = key ? m.pick.options[key] : undefined;
      if (!key || !o) return;
      const piece = m.pick.piece;
      if (o.swap && piece) out.parts = out.parts.map((p) => (p === piece ? `${p}.${key}` : p));
      out.features.push(...(o.features ?? []));
      mul(o.stats, (k) => k);
      if (o.kind) out.kind = o.kind;
      if (o.hit) out.effects.push(...o.hit);
      if (o.word) out.words.push(o.word);
    }
  });
  out.words = out.words.slice(0, 2);
  return out;
}

const scaleOf = (make: number, i: number): number => roll(make, i, 0) + roll(make, i, 1) - 1;
/** Past this a scale dial shows in the name ("long", "short"); a chosen end lands there. */
const SCALE_WORD = 0.55;

function pickOf(m: GearMakeDef, make: number, i: number): string | undefined {
  const opts = Object.entries(m.pick?.options ?? {});
  let at = roll(make, i, 2) * opts.reduce((a, [, o]) => a + (o.rarity ?? 1), 0);
  return (opts.find(([, o]) => (at -= o.rarity ?? 1) <= 0) ?? opts[opts.length - 1])?.[0];
}

/** A make dial a maker can set: a scale's two ends and its middle, or a pick's options. */
export interface MakeDial {
  id: string;
  options: string[];
}

const scaleOptions = (m: GearMakeDef): string[] => [m.scale?.words?.[0] ?? 'less', 'middling', m.scale?.words?.[1] ?? 'more'];

/** The dials of form `form`, in table order. */
export function dialsOf(t: GearTables, form: string): MakeDial[] {
  return Object.entries(t.makes)
    .filter(([, m]) => m.forms.includes(form))
    .map(([id, m]) => ({ id, options: m.pick ? Object.keys(m.pick.options) : scaleOptions(m) }));
}

/** Where dial `m` (table place `i`) comes out on make `make`. */
function dialAt(m: GearMakeDef, make: number, i: number): string | undefined {
  if (m.pick) return pickOf(m, make, i);
  const v = scaleOf(make, i);
  return scaleOptions(m)[v < -SCALE_WORD ? 0 : v > SCALE_WORD ? 2 : 1];
}

/** The first make number from `start` whose dials come out as `want` says (dials it leaves out roll freely); `start` if none. */
export function makeFor(t: GearTables, form: string, want: Readonly<Record<string, string>>, start: number): number {
  const rows = Object.entries(t.makes)
    .map(([id, m], i) => ({ m, i, w: want[id] }))
    .filter((d) => d.m.forms.includes(form) && d.w !== undefined);
  if (!rows.length) return start;
  for (let n = 0; n < MAKES; n++) {
    const make = ((start - 1 + n) % MAKES) + 1;
    if (rows.every((d) => dialAt(d.m, make, d.i) === d.w)) return make;
  }
  return start;
}

/** Make numbers run 1..999999 (gear ids keep at most six digits). */
const MAKES = 999999;
