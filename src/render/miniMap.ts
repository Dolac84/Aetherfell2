// The map's miniature as each frame draws it: how far it has opened, the spot it stands on (where you opened it), its marks.
import type { Entity, MiniMapDef, SimState } from '../types';
import { CONTENT } from '../content';
import { heartDef, heartsAt, reachOf } from '../sim/hearts';
import { HOME } from '../sim/recall';

/** A place found (0) or not yet found (1), a friend (2), a beam to go by (4); 3 is the arrow you are (gpuMiniMapShader). */
export type MiniKind = 0 | 1 | 2 | 4;

/** A mark on the miniature: its world spot and the name over it ('' none). */
export interface MiniMark {
  x: number;
  y: number;
  kind: MiniKind;
  name: string;
  /** A beam to go by: what picking it presses (`InputSnapshot.mapGo`), and how brightly it stands. */
  go?: number;
  bright?: number;
}

/** A name over a mark, where it lands on the screen (0..1 across and down) and how strongly it shows. */
export interface MiniLabel {
  text: string;
  x: number;
  y: number;
  kind: MiniKind;
  alpha: number;
}

export interface MiniMapFrame {
  def: MiniMapDef;
  /** How far the land has grown out from you, in metres of the miniature (0: nothing; radius + band: all of it). */
  front: number;
  /** 0 closed .. 1 fully open, eased. */
  shown: number;
  /** Where it stands (world: where you opened it), the height of its base and of the ground it stands on, the land's height
   * there (the model's level), and which way you face. */
  x: number;
  y: number;
  base: number;
  feet: number;
  ground: number;
  angle: number;
  /** The realm has a sky (clouds, rain and their shadows hang over the model). */
  sky: boolean;
  marks: readonly MiniMark[];
}

/** Opening slows into place; closing speeds up as it sinks. */
export function miniEase(phase: number): number {
  const p = Math.max(0, Math.min(1, phase));
  return 1 - (1 - p) ** 3;
}

/** How far out the land stands at an eased share shown. */
export function miniFront(shown: number, d: MiniMapDef): number {
  return shown * (d.radius + d.open.band);
}

/** The base's height at a share shown, over the ground it stands on: it climbs from the floor to knee height as it opens. */
export function miniBase(feet: number, shown: number, d: MiniMapDef): number {
  return feet + d.height * (1 - d.open.lift * (1 - shown));
}

/** Where it was opened: it stays there while you walk round it. */
interface Anchor {
  x: number;
  y: number;
  feet: number;
  ground: number;
  realm: string;
}

/** How far off the line of sight (radians) a beam is still the one you look at, and the light of one: out of reach, in reach, looked at. */
const AIM = 0.09;
const BEAM = { dead: 0.25, live: 1.2, aimed: 2.4 };

export class MiniMap {
  /** The beam you are looking at (`MiniMark.go`), or null. */
  aimed: number | null = null;
  /** Wanted open (the M key); the miniature grows or sinks toward it. */
  open = false;
  /** Set when it folded away by itself (you walked off or changed realm): the map key's state should follow. */
  folded = false;
  private phase = 0;
  private wasOpen = false;
  private anchor: Anchor | null = null;
  private readonly marks: MiniMark[] = [];
  private readonly out: MiniMapFrame;

  constructor(private readonly def: MiniMapDef = CONTENT.miniMap) {
    this.out = { def, front: 0, shown: 0, x: 0, y: 0, base: 0, feet: 0, ground: 0, angle: 0, sky: true, marks: this.marks };
  }

  /** Moves the opening on by `dt` seconds; null while wholly closed (nothing to draw). You stand at x, y on `feet` over
   * land of height `groundHere`; those are taken as its spot when it opens. */
  step(dt: number, state: SimState, me: Entity | undefined, x: number, y: number, feet: number, groundHere: number): MiniMapFrame | null {
    const d = this.def;
    if (!me) this.open = false;
    const a = this.anchor;
    const away = !!a && (Math.hypot(x - a.x, y - a.y) > d.leave || a.realm !== state.realm);
    if (this.open && away) {
      if (this.wasOpen) {
        this.open = false;
        this.folded = true;
      } else {
        // Opened again somewhere else before the last one had sunk: it starts afresh here.
        this.phase = 0;
        this.anchor = null;
      }
    }
    this.wasOpen = this.open;
    if (this.open && !this.anchor) this.anchor = { x, y, feet, ground: groundHere, realm: state.realm };
    this.phase = Math.max(0, Math.min(1, this.phase + (this.open ? dt / d.open.seconds : -dt / d.close.seconds)));
    const at = this.anchor;
    if (this.phase <= 0 || !me || !at) {
      this.anchor = null;
      return null;
    }
    const shown = miniEase(this.phase);
    const o = this.out;
    o.shown = shown;
    o.front = miniFront(shown, d);
    o.x = at.x;
    o.y = at.y;
    o.base = miniBase(at.feet, shown, d);
    o.feet = at.feet;
    o.ground = at.ground;
    o.angle = me.angle;
    const realm = CONTENT.realms[state.realm];
    o.sky = !realm || realm.sky;
    this.collect(state, me, at.x, at.y, d);
    return o;
  }

  /** Carried with you: the land round x, y, whose level there is `ground`, standing `shown` of the way over what it lies on. */
  held(state: SimState, me: Entity, x: number, y: number, ground: number, shown: number, angle: number): MiniMapFrame {
    const d = this.def;
    const k = Math.min(1, shown);
    Object.assign(this.out, { shown: k, front: miniFront(k, d), x, y, base: d.height * shown, feet: 0, ground, angle, sky: CONTENT.realms[state.realm]?.sky ?? true });
    this.collect(state, me, x, y, d);
    return this.out;
  }

  /** Which beam a look from `eye` along `fwd` rests on: the one passing nearest the line of sight, which then stands brighter. */
  aim(f: MiniMapFrame | null, eye: { x: number; y: number; z: number }, fwd: readonly [number, number, number]): void {
    this.aimed = null;
    if (!f) return;
    const d = this.def;
    let best: MiniMark | undefined;
    let off = AIM;
    for (const m of f.marks) {
      if (m.go === undefined) continue;
      const k = d.radius / d.reach;
      const x = f.x + (m.x - f.x) * k - eye.x;
      const y = f.y + (m.y - f.y) * k - eye.y;
      for (let i = 0; i <= 8; i++) {
        const z = f.base + (d.marks.beamHeight + d.marks.orb * 3) * f.shown * (i / 8) - eye.z;
        const a = Math.acos(Math.max(-1, Math.min(1, (x * fwd[0] + y * fwd[1] + z * fwd[2]) / Math.max(0.01, Math.hypot(x, y, z)))));
        if (a < off) (off = a), (best = m);
      }
    }
    if (!best) return;
    this.aimed = best.go ?? null;
    best.bright = Math.max(best.bright ?? 0, (best.bright ?? 0) < 1 ? BEAM.dead * 2 : BEAM.aimed);
  }

  /** The beams a lamp raises: its own, and where it last called you from; past the rim they stand on it, toward where they are. */
  private beams(state: SimState, me: Entity, x: number, y: number, d: MiniMapDef): void {
    if (CONTENT.realms[state.realm]?.ground !== 'surface') return;
    const mine = heartsAt(state, CONTENT, me.pos.x, me.pos.y);
    (state.hearts ?? []).forEach((h, i) => {
      const says = heartDef(CONTENT, h)?.recall;
      if (!says || !h.away || reachOf(CONTENT, h) <= 0) return;
      const live = mine.includes(h);
      const beam = (to: { x: number; y: number }, back: 0 | 1): void => {
        const [dx, dy] = [to.x - x, to.y - y];
        const k = Math.hypot(dx, dy);
        const s = k > d.reach * 0.96 ? (d.reach * 0.96) / k : 1;
        this.marks.push({ x: x + dx * s, y: y + dy * s, kind: 4, name: live ? (back ? says.back : says.home) : says.dead, go: i * 2 + back, bright: live ? BEAM.live : BEAM.dead });
      };
      if (Math.hypot(h.x - me.pos.x, h.y - me.pos.y) > HOME) beam(h, 0);
      if (h.back) beam(h.back, 1);
    });
  }

  /** Nearest places first (names on the nearest found ones), then friends; a friend past the rim stands on it, toward them. */
  private collect(state: SimState, me: Entity, x: number, y: number, d: MiniMapDef): void {
    const m = this.marks;
    m.length = 0;
    this.beams(state, me, x, y, d);
    const near = state.locations
      .map((l) => ({ l, k: Math.hypot(l.pos.x - x, l.pos.y - y) }))
      .filter(({ k }) => k <= d.reach)
      .sort((a, b) => a.k - b.k)
      .slice(0, d.marks.places);
    let names = 0;
    for (const { l } of near) {
      const named = l.discovered && names < d.marks.names;
      if (named) names++;
      m.push({ x: l.pos.x, y: l.pos.y, kind: l.discovered ? 0 : 1, name: named ? l.name : '' });
      for (const h of l.heard ?? []) m.push({ x: h.x, y: h.y, kind: 0, name: h.name });
    }
    for (const id of Object.values(state.players)) {
      const o = state.entities.get(id);
      if (!o || o === me || !o.player) continue;
      const dx = o.pos.x - x;
      const dy = o.pos.y - y;
      const k = Math.hypot(dx, dy);
      const s = k > d.reach * 0.96 ? (d.reach * 0.96) / k : 1;
      m.push({ x: x + dx * s, y: y + dy * s, kind: 2, name: o.player.name });
    }
  }
}
