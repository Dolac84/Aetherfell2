// The map's miniature as each frame draws it: how far it has opened, the spot it stands on (before you, where you opened it), its marks.
import type { Entity, MapPour, MiniMapDef, SimState } from '../types';
import { CONTENT } from '../content';
import { RUNE_SHOW } from '../content/runeShow';
import { heartDef, heartsAt, reachOf } from '../sim/hearts';
import { HOME } from '../sim/recall';
import { fitted, flatStand, mapIn, type MapStand } from './mapStand';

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
  /** Where it hangs, from the eye (m). */
  at: readonly [number, number, number];
}

export interface MiniMapFrame {
  def: MiniMapDef;
  /** How far the land has grown out from you, in metres of the miniature (0: nothing; radius + band: all of it). */
  front: number;
  /** 0 closed .. 1 fully open, eased. */
  shown: number;
  /** The world spot in its middle (where you opened it). */
  x: number;
  y: number;
  /** Where it stands, how the ground leans there (rise a metre along x and y), the height of its base and of the ground
   * under its middle, the land's height where you opened it (the model's level), and which way you face. */
  at: { x: number; y: number };
  lean: readonly [number, number];
  base: number;
  feet: number;
  ground: number;
  angle: number;
  /** How far the ring of runes is drawn round, 0..1: it is there before the first block lands. */
  ring: number;
  /** Seconds through the opening, for the blocks on their way (null: none are, it is only carried); 1 while they go back into the book. */
  clock: number | null;
  back: number;
  /** The land is halls dug out of rock. */
  below: boolean;
  /** Its names may be read (the book is out of the way), 0..1. */
  names: number;
  /** The realm has a sky (clouds, rain and their shadows hang over the model). */
  sky: boolean;
  marks: readonly MiniMark[];
}

/** Quick over the few blocks in the middle, then slower out, so about as many land in one moment as in the next. */
export const MINI_EASE = 0.68;
export function miniEase(phase: number): number {
  return Math.max(0, Math.min(1, phase)) ** MINI_EASE;
}

/** Seconds from the key to the last block standing. */
export const miniSpan = (d: MiniMapDef): number => d.stream.delay + d.stream.fly + d.open.seconds;

/** How far out the growing edge is at an eased share shown (it goes past the rim: some blocks stand later than others). */
export function miniFront(shown: number, d: MiniMapDef): number {
  return shown * (d.radius + d.open.band + d.stream.spread);
}

/** The base's height at a share shown, over the ground it stands on: it climbs from the floor to knee height as it opens. */
export function miniBase(feet: number, shown: number, d: MiniMapDef): number {
  return feet + d.height * (1 - d.open.lift * (1 - shown));
}

/** Where it was opened and where it stands: it stays there while you walk round it. */
interface Anchor {
  x: number;
  y: number;
  stand: MapStand;
  ground: number;
  realm: string;
}

/** How far off the line of sight (radians) a beam is still the one you look at, and the light of one: out of reach, in reach, looked at. */
const AIM = 0.09;
const BEAM = { dead: 0.25, live: 1.2, aimed: 2.4 };

const below = (realm: string): boolean => (CONTENT.realms[realm]?.ground ?? 'surface') !== 'surface';

export class MiniMap {
  /** The beam you are looking at (`MiniMark.go`), or null. */
  aimed: number | null = null;
  /** Wanted open (the M key); the miniature grows or sinks toward it. */
  open = false;
  /** Set when it folded away by itself (you walked off or changed realm): the map key's state should follow. */
  folded = false;
  /** Seconds through the opening: on while it opens, back while it closes. */
  private clock = 0;
  private wait = 0;
  private turned = 0;
  /** The land landing (+) or leaving (-), in shares of the whole a second, and 0..1 how thick the stream at the book is. */
  rate = 0;
  flow = 0;
  private wasOpen = false;
  private anchor: Anchor | null = null;
  private readonly marks: MiniMark[] = [];
  private readonly out: MiniMapFrame;
  /** `whole` as it is here: under the ground, or made smaller to fit. */
  private def: MiniMapDef;

  constructor(private readonly whole: MiniMapDef = CONTENT.miniMap) {
    const def = (this.def = whole);
    this.out = { def, front: 0, shown: 0, x: 0, y: 0, at: { x: 0, y: 0 }, lean: [0, 0], base: 0, feet: 0, ground: 0, angle: 0, ring: 0, clock: null, back: 0, below: false, names: 1, sky: true, marks: this.marks };
  }

  /** Moves the opening on by `dt` seconds; null while wholly closed (nothing to draw). You stand at x, y on `feet` over
   * land of height `groundHere`; as it opens, `stand` finds it a place before you. */
  step(dt: number, state: SimState, me: Entity | undefined, x: number, y: number, feet: number, groundHere: number, stand: (d: MiniMapDef) => MapStand = (d) => flatStand(d, x, y, feet, me?.angle ?? 0)): MiniMapFrame | null {
    let d = this.def;
    if (!me) this.open = false;
    const a = this.anchor;
    const away = !!a && (Math.hypot(x - a.x, y - a.y) > d.leave || a.realm !== state.realm);
    if (this.open && away) {
      if (this.wasOpen) {
        this.open = false;
        this.folded = true;
      } else {
        // Opened again somewhere else before the last one had sunk: it starts afresh here.
        this.clock = 0;
        this.anchor = null;
      }
    }
    if (!this.open && this.wasOpen) this.wait = d.close.wait;
    this.wasOpen = this.open;
    // Another realm has nothing of it left to gather.
    if (a && a.realm !== state.realm) this.clock = 0;
    if (this.open && !this.anchor) {
      const here = mapIn(this.whole, state.realm);
      this.anchor = { x, y, stand: stand(here), ground: groundHere, realm: state.realm };
      d = this.def = fitted(here, this.anchor.stand.size);
    }
    const span = miniSpan(d);
    this.wait = Math.max(0, this.wait - dt);
    const was = this.clock;
    this.clock = Math.max(0, Math.min(span, was + (this.open ? dt : this.wait > 0 ? 0 : (-dt * span) / d.close.seconds)));
    this.turned = Math.max(0, Math.min(1, this.turned + (this.open ? -dt : dt) / 0.12));
    this.rate = dt > 0 ? (this.stood(this.clock) - this.stood(was)) / dt : 0;
    this.flow = Math.min(1, Math.abs(this.stood(this.clock + d.stream.fly) - this.stood(was + d.stream.fly)) / Math.max(1e-4, dt));
    const at = this.anchor;
    if (this.clock <= 0 || !me || !at) {
      this.anchor = null;
      return null;
    }
    const shown = this.shownAt(this.clock);
    const o = this.out;
    o.shown = shown;
    o.front = miniFront(shown, d);
    o.x = at.x;
    o.y = at.y;
    const s = at.stand;
    o.def = d;
    o.at.x = s.x;
    o.at.y = s.y;
    o.lean = s.lean;
    o.base = miniBase(s.floor, shown, d) + s.lift * shown;
    o.feet = s.floor;
    o.below = below(state.realm);
    o.names = Math.max(0, Math.min(1, (this.clock - span + 0.25) / 0.25));
    o.ground = at.ground;
    o.angle = me.angle;
    o.ring = Math.min(1, this.clock / (d.stream.delay + d.stream.fly));
    o.clock = this.clock;
    o.back = this.turned;
    const realm = CONTENT.realms[state.realm];
    o.sky = !realm || realm.sky;
    this.collect(state, me, at.x, at.y, d);
    return o;
  }

  private shownAt(clock: number): number {
    const s = this.def.stream;
    if (clock >= miniSpan(this.def)) return 1;
    return miniEase((clock - s.delay - s.fly) / this.def.open.seconds);
  }

  /** The share of the land standing. */
  private stood(clock: number): number {
    return Math.min(1, (miniFront(this.shownAt(clock), this.def) / this.def.radius) ** 2);
  }

  /** The book is wanted out: blocks are on their way from it, or are to be gathered. It begins to shut early enough for the covers to meet on the last of them. */
  get streaming(): boolean {
    const d = this.def;
    const span = miniSpan(d);
    return this.open ? this.clock < span - 0.25 : this.clock > d.stream.delay + (RUNE_SHOW.shut.gather * span) / d.close.seconds;
  }

  /** What is to be heard and seen of it as it builds: the land's middle on the ground, how far out the edge is (m), its blocks' comings and goings. */
  get pour(): MapPour | null {
    const o = this.out;
    if (this.clock <= 0) return null;
    return { x: o.at.x, y: o.at.y, z: o.base, front: Math.min(this.def.radius, o.front), radius: this.def.radius, ring: this.def.radius * this.def.runes.radius, back: !this.open, on: this.streaming, clock: this.clock, rate: this.rate, flow: this.flow, built: this.clock >= miniSpan(this.def) };
  }

  /** Carried with you: the land round x, y, whose level there is `ground`, standing `shown` of the way over what it lies on. */
  held(state: SimState, me: Entity, x: number, y: number, ground: number, shown: number, angle: number): MiniMapFrame {
    const d = (this.def = mapIn(this.whole, state.realm));
    const k = Math.min(1, shown);
    Object.assign(this.out, { def: d, at: { x, y }, below: below(state.realm), shown: k, ring: k, front: miniFront(k, d), x, y, base: d.height * shown, feet: 0, ground, angle, sky: CONTENT.realms[state.realm]?.sky ?? true });
    this.collect(state, me, x, y, d);
    return this.out;
  }

  /** Which beam a look from `eye` along `fwd` rests on: the one passing nearest the line of sight, which then stands brighter. */
  aim(f: MiniMapFrame | null, eye: { x: number; y: number; z: number }, fwd: readonly [number, number, number]): void {
    this.aimed = null;
    if (!f) return;
    const d = f.def;
    let best: MiniMark | undefined;
    let off = AIM;
    for (const m of f.marks) {
      if (m.go === undefined) continue;
      const k = d.radius / d.reach;
      const x = f.at.x + (m.x - f.x) * k - eye.x;
      const y = f.at.y + (m.y - f.y) * k - eye.y;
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
