// Limbs in pictures: which parts of a recipe make each limb of a body part, the body without the ones cut off, a lost one alone
import type { ArtDef, ArtPart, Vec3 } from '../../types';
import { HAND_SLOT } from '../../types';

/** One limb: the topmost part marked with the body part's slot and everything hung on it; `twin` = its mirrored copy. */
interface Limb {
  root: ArtPart;
  twin: boolean;
  parts: ReadonlySet<ArtPart>;
}

const found = new WeakMap<ArtDef, Map<string, Limb[]>>();

/**
 * The limbs of `region` in the order they come off (the sim only counts them): the one holding the weapon first, then
 * each mirrored twin before its original, in recipe order. Nothing here knows a creature: arms, legs, heads and necks
 * are just parts marked `wear` (content/bodyPlans.ts).
 */
export function limbsOf(def: ArtDef, region: string): readonly Limb[] {
  let byRegion = found.get(def);
  if (!byRegion) found.set(def, (byRegion = new Map()));
  const hit = byRegion.get(region);
  if (hit) return hit;
  const wearOf = new Map(def.parts.filter((p) => p.id).map((p) => [p.id, p.wear]));
  const limbs: Limb[] = [];
  for (const root of def.parts) {
    if (root.wear !== region || (root.parent && wearOf.get(root.parent) === region)) continue;
    const parts = new Set<ArtPart>([root]);
    const ids = new Set(root.id ? [root.id] : []);
    for (let grew = true; grew; ) {
      grew = false;
      for (const p of def.parts) if (!parts.has(p) && p.parent && ids.has(p.parent)) {
        parts.add(p);
        if (p.id) ids.add(p.id);
        grew = true;
      }
    }
    if (root.mirror) limbs.push({ root, twin: true, parts });
    limbs.push({ root, twin: false, parts });
  }
  const holds = (l: Limb): number => (!l.twin && [...l.parts].some((p) => p.wear === HAND_SLOT) ? 1 : 0);
  limbs.sort((a, b) => holds(b) - holds(a));
  byRegion.set(region, limbs);
  return limbs;
}

/** The recipe's parts without the first `n` limbs of each cut-off body part (a twin goes by losing its mirror copy). */
export function withoutLost(def: ArtDef, cut: Readonly<Record<string, number>>): ArtPart[] {
  const drop = new Set<ArtPart>();
  const unmirror = new Set<ArtPart>();
  for (const [region, n] of Object.entries(cut)) for (const l of limbsOf(def, region).slice(0, n)) for (const p of l.parts) (l.twin ? unmirror : drop).add(p);
  return def.parts.flatMap((p) => (drop.has(p) ? [] : unmirror.has(p) && p.mirror ? [{ ...p, mirror: false }] : [p]));
}

const side = (v: Vec3 | undefined): Vec3 | undefined => (v ? [v[0], v[1], -v[2]] : undefined);

/** Limb `k` of `region` alone, standing where it grew on the body (a twin on its own side): what flies off when it is cut. */
export function limbAlone(def: ArtDef, region: string, k: number): ArtDef | null {
  const l = limbsOf(def, region)[k];
  if (!l) return null;
  const parts: ArtPart[] = [];
  for (const p of def.parts) {
    if (!l.parts.has(p) || (l.twin && !p.mirror)) continue;
    const q: ArtPart = l.twin
      ? { ...p, mirror: false, at: side(p.at), pivot: side(p.pivot), ...(p.yaw !== undefined ? { yaw: -p.yaw } : {}), ...(p.roll !== undefined ? { roll: -p.roll } : {}) }
      : { ...p, mirror: false };
    if (p === l.root) delete q.parent;
    parts.push(q);
  }
  return { ...def, parts };
}
