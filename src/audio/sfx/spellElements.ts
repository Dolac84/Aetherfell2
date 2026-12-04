// Which aether elements a spell or status is made of, and how strongly, from what its effects actually do.
import type { Content, Effect, StatusDef } from '../../types';
import { clamp } from './vary';

export type Element = 'flame' | 'water' | 'frost' | 'wind' | 'earth' | 'life' | 'venom' | 'blade' | 'arcane' | 'oil' | 'summon' | 'warmth' | 'daze';

export type Mix = Map<Element, number>;

/** Status tags that name a feeling the sound palette knows. Unknown tags fall back to 'arcane'. */
const TAG_ELEMENT: Readonly<Record<string, Element>> = {
  fire: 'flame',
  cold: 'frost',
  water: 'water',
  poison: 'venom',
  stun: 'daze',
  warm: 'warmth',
};

export function add(m: Mix, el: Element, w: number): void {
  if (w > 0) m.set(el, (m.get(el) ?? 0) + w);
}

/** Which elements a list of effects is made of, and how strongly. */
export function elementsOf(c: Content, effects: readonly Effect[], into: Mix = new Map(), depth = 0): Mix {
  for (const e of effects) {
    switch (e.type) {
      case 'damage': {
        const w = clamp(e.amount / 8, 0.2, 1.5);
        if (e.kind === 'fire') add(into, 'flame', w);
        else if (e.kind === 'cold') add(into, 'frost', w);
        else if (e.kind === 'poison') add(into, 'venom', w);
        else if (e.kind === 'blunt' || e.kind === 'fall') add(into, 'earth', w * 1.2);
        else if (e.kind === 'cut' || e.kind === 'pierce') add(into, 'blade', w);
        else add(into, 'arcane', w);
        break;
      }
      case 'heat':
        add(into, 'flame', e.amount);
        break;
      case 'soak':
        add(into, 'water', e.amount * 1.2);
        break;
      case 'chill':
        add(into, 'frost', e.amount);
        break;
      case 'push':
        add(into, 'wind', clamp((e.force + (e.lift ?? 0)) / 10, 0.15, 1.4));
        break;
      case 'heal':
        add(into, 'life', clamp(e.amount / 12, 0.4, 1.5));
        break;
      case 'restore':
        add(into, 'life', 0.5);
        break;
      case 'cure':
        add(into, 'life', 0.35);
        break;
      case 'coat':
        add(into, 'oil', 1);
        break;
      case 'spawn':
        add(into, 'summon', 1);
        break;
      case 'status': {
        const s = c.statuses[e.id];
        if (s && depth < 2) statusElements(c, s, into, 0.35, depth + 1);
        else add(into, 'arcane', 0.4);
        break;
      }
    }
  }
  return into;
}

export function statusElements(c: Content, s: StatusDef, into: Mix, w: number, depth: number): void {
  let known = false;
  for (const tag of s.tags) {
    const el = TAG_ELEMENT[tag];
    if (el) {
      add(into, el, w);
      known = true;
    }
  }
  if (s.disables) {
    add(into, 'daze', w * 0.6);
    known = true;
  }
  for (const ev of s.every) {
    const sub = elementsOf(c, ev.effects, new Map(), depth);
    for (const [el, v] of sub) add(into, el, v * w * 0.5);
    if (sub.size) known = true;
  }
  if (!known) add(into, 'arcane', w * 0.5);
}

/** The strongest elements first, with weights normalised so the loudest is 1. */
export function ranked(m: Mix, max = 3): [Element, number][] {
  const list = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, max);
  const top = list[0]?.[1] ?? 1;
  return list.map(([el, w]) => [el, clamp(w / top, 0.25, 1)]);
}

/** How a spell colour tints its sound: brighter, bluer colours sound higher and clearer. */
export function brightness(color: { r: number; g: number; b: number }): number {
  const lum = (0.3 * color.r + 0.59 * color.g + 0.11 * color.b) / 255;
  const cool = (color.b - color.r) / 255;
  return 0.8 + lum * 0.35 + cool * 0.2;
}
