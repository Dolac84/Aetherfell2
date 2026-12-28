// Spell looks blended from the element runes' looks and bent by the form and augments, pure and deterministic
import type { Color, EssenceLook, EssencePart, LookTweak, MoteLook, SpellLook } from '../types';

/**
 * Blends the essences' looks into one, then lets the shape and power runes bend it. The first
 * essence leads (it sets most of the feel), the others pull it their way. A small fixed seed from
 * the rune list nudges colour and strands so even close combinations look a little different.
 * Pure and deterministic, like the rest of spellcraft.
 */
export function composeLook(essences: readonly EssencePart[], tweaks: readonly (LookTweak | undefined)[], power: number, id: string): SpellLook {
  const looks = essences.map(essenceLook);
  const lead = looks.length > 1 ? 0.6 : 1;
  const weights = looks.map((_, i) => (i === 0 ? lead : (1 - lead) / (looks.length - 1)));
  const seed = hash01(id);
  let motes = blendMotes(looks.map((l) => l.motes), weights);
  // Each different element keeps a layer of its own, thickest first in line.
  let parts = [...new Set(looks.map((l) => l.motes))];
  const wakes = looks.map((l, i) => ({ m: l.wake, w: weights[i] ?? 0 })).filter((x): x is { m: MoteLook; w: number } => !!x.m);
  let wake = wakes.length ? blendMotes(wakes.map((x) => x.m), wakes.map((x) => x.w)) : undefined;
  let strands = Math.max(0, ...looks.map((l) => l.strands));
  // Mixed essences twist together: one extra strand per extra essence.
  strands += looks.length - 1;
  for (const t of tweaks) {
    if (!t) continue;
    motes = tweakMotes(motes, t);
    parts = parts.map((m) => tweakMotes(m, t));
    if (wake) wake = tweakMotes(wake, t);
    strands += t.strands ?? 0;
  }
  // Stronger spells are fuller and a little bigger.
  const p = Math.max(0.3, power);
  const full = (m: MoteLook): MoteLook => ({ ...m, density: m.density * Math.sqrt(p), size: m.size * Math.pow(p, 0.25), streak: Math.min(10, m.streak) });
  motes = full(motes);
  parts = parts.map(full);
  // The seed shifts the core colour slightly towards the edge colour or away from it.
  const shift = (seed - 0.5) * 0.3;
  motes = { ...motes, core: mixColor(motes.core, motes.edge, Math.max(0, shift)) };
  strands = Math.max(0, Math.min(5, Math.round(strands + (seed > 0.8 ? 1 : 0))));
  const anchors = [...new Set(looks.flatMap((l) => l.anchors ?? []))];
  const sides = parts.length > 1 ? { parts } : {};
  return wake ? { motes, ...sides, wake, strands, seed, anchors } : { motes, ...sides, strands, seed, anchors };
}

/** An essence's look, or plain glowing motes in its colour when it has none. */
export function essenceLook(e: EssencePart): EssenceLook {
  if (e.look) return e.look;
  const c = e.color;
  return {
    motes: { core: mixColor(c, { r: 255, g: 255, b: 255 }, 0.4), edge: c, glow: 0.8, soft: 0.3, size: 0.12, grow: -0.4, life: 0.7, lift: 0, drag: 1, swirl: 0, jitter: 0.1, density: 24, spread: 3.5, upward: 0, streak: 0 },
    strands: 1,
  };
}

function blendMotes(list: readonly MoteLook[], w: readonly number[]): MoteLook {
  const sum = (f: (m: MoteLook) => number): number => list.reduce((s, m, i) => s + f(m) * (w[i] ?? 0), 0);
  const col = (f: (m: MoteLook) => Color): Color => ({ r: Math.round(sum((m) => f(m).r)), g: Math.round(sum((m) => f(m).g)), b: Math.round(sum((m) => f(m).b)) });
  return {
    core: col((m) => m.core),
    edge: col((m) => m.edge),
    glow: sum((m) => m.glow),
    soft: sum((m) => m.soft),
    size: sum((m) => m.size),
    grow: sum((m) => m.grow),
    life: sum((m) => m.life),
    lift: sum((m) => m.lift),
    drag: sum((m) => m.drag),
    swirl: sum((m) => m.swirl),
    jitter: sum((m) => m.jitter),
    density: sum((m) => m.density),
    spread: sum((m) => m.spread),
    upward: sum((m) => m.upward),
    streak: sum((m) => m.streak),
  };
}

function tweakMotes(m: MoteLook, t: LookTweak): MoteLook {
  return {
    ...m,
    size: m.size * (t.size ?? 1),
    density: m.density * (t.density ?? 1),
    spread: m.spread * (t.spread ?? 1),
    life: m.life * (t.life ?? 1),
    swirl: m.swirl * (t.swirl ?? 1) + (t.swirl && t.swirl > 1 && m.swirl === 0 ? (t.swirl - 1) * 0.5 : 0),
    jitter: m.jitter * (t.jitter ?? 1),
    streak: m.streak * (t.streak ?? 1),
  };
}

function mixColor(a: Color, b: Color, t: number): Color {
  return { r: Math.round(a.r + (b.r - a.r) * t), g: Math.round(a.g + (b.g - a.g) * t), b: Math.round(a.b + (b.b - a.b) * t) };
}

/** A stable 0..1 number from a string (FNV-1a). */
function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}
