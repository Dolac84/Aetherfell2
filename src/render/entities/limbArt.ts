// Limbs in pictures: which parts of a recipe make each limb of a body part, the body without the ones cut off, a lost one alone
import type { ArtDef, ArtPart, Vec3 } from '../../types';

/** One limb: the topmost part marked with the body part's slot and everything hung on it; `twin` = its mirrored copy. */
interface Limb {
  root: ArtPart;
  twin: boolean;
  parts: ReadonlySet<ArtPart>;
}

const found = new WeakMap<ArtDef, Map<string, Limb[]>>();

/**
 * The limbs of `region` by number (content/hands.ts): in pairs from the front, the left of each pair first. Nothing here
 * knows a creature: arms, legs, heads and necks are just parts marked `wear` (content/bodyPlans.ts).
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
    limbs.push({ root, twin: false, parts });
    if (root.mirror) limbs.push({ root, twin: true, parts });
  }
  const [fore, left] = [(l: Limb): number => l.root.at?.[0] ?? 0, (l: Limb): number => (l.root.at?.[2] ?? 0) * (l.twin ? -1 : 1)];
  limbs.sort((p, q) => fore(q) - fore(p) || left(q) - left(p));
  byRegion.set(region, limbs);
  return limbs;
}

type Stain = NonNullable<ArtPart['stain']>;

/** The recipe's parts without the limbs in `cut` (by number), the hurt ones in `stains` smeared; a part and its mirrored twin part ways where they differ. */
export function limbed(def: ArtDef, cut: Readonly<Record<string, readonly number[]>>, stains: Readonly<Record<string, readonly (Stain | undefined)[]>> = {}): ArtPart[] {
  const now = { own: new Map<ArtPart, Stain | null>(), twin: new Map<ArtPart, Stain | null>() };
  for (const region of new Set([...Object.keys(cut), ...Object.keys(stains)]))
    limbsOf(def, region).forEach((l, k) => {
      const s = cut[region]?.includes(k) ? null : stains[region]?.[k];
      if (s !== undefined) for (const p of l.parts) if (!l.twin || p.mirror) now[l.twin ? 'twin' : 'own'].set(p, s);
    });
  return def.parts.flatMap((p) => {
    const [own, twin] = [now.own.get(p), p.mirror ? now.twin.get(p) : null];
    const as = (s: Stain | null | undefined, mirror: ArtPart['mirror']): ArtPart[] => (s === null ? [] : [{ ...p, mirror, ...(s ? { stain: s } : {}) }]);
    if (own === undefined && (!p.mirror || twin === undefined)) return [p];
    return p.mirror ? [...as(own, false), ...as(twin, 'only')] : as(own, p.mirror);
  });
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
