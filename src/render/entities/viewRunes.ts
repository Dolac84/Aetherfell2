// Your runebook in the view: the book thrust open in the other hand, the hand that draws, and where every rune, line and circle is this frame (vfx/runeSheet.ts paints those)
import type { Entity, RuneId, SpellPagesView, ViewmodelDef } from '../../types';
import { BOOK_MAP, BOOK_MAP_HOLD as M, CONTENT, PAGES, composeSpell, spellKey } from '../../content';
import { RUNE_SHOW as S } from '../../content/runeShow';
import { mapFacing, mapView, type Lens, type MapPose, type OpenPages } from '../bookMap';
import type { MiniLabel } from '../miniMap';
import { camBasis } from '../gpu/glUtil';
import { glowDisc, type Surface } from '../vfx/glow';
import { WARN, legible, runeColour, spellHues, type Rgb } from '../vfx/runeColour';
import { LEAF, bookArt } from './bookArt';
import { gestureFrame, mixShape } from './handRig';
import { RuneShow } from './runeShow';
import { blitWarped, type HeldSprite, type WarpPoints } from './spriteWarp';
import { drawHand, type ArmLook } from './viewArm';
import type { ViewFrame } from './viewFrame';
import { placePages, type PagesSeen } from './viewPages';

type P2 = { x: number; y: number };
type P3 = { x: number; y: number; z: number };

/** One rune as it hangs in the view: places in screen heights from the middle (x right, y down). */
export interface RuneSeen extends P2 {
  rune: RuneId;
  glyph: string;
  name: string;
  c: Rgb;
  /** Its size and strength: 0 in the book, 1 in its place. */
  k: number;
  linked: boolean;
  over: boolean;
  /** 1 as it joins the line, fading. */
  flash: number;
}

/** All of the drawing in the air this frame. */
export interface RuneLayout {
  runes: RuneSeen[];
  /** The line's corners in the order drawn, and the pen (null once the book shuts). */
  line: P2[];
  pen: P2 | null;
  ring: P2 & { r: number; k: number; spin: number };
  pulse: number;
  /** 0..1 how brightly the pages flash as the covers meet (0 when they have not). */
  slam: number;
  book: P2;
  core: Rgb;
  edge: Rgb;
  /** The elements' colours the circle runs through. */
  hues: readonly Rgb[];
  title: string;
  note: string;
  low: boolean;
  /** The spells cast lately, while the book is held open on them. */
  pages?: PagesSeen;
  /** The small map over the open pages: how it lies, where north's letter goes, how fast it turns (rad/s) and the names on it. */
  map?: MapPose & { lens: Lens; north: P2; turn: number; labels: readonly MiniLabel[] };
  /** The open pages, while the full map streams out of them or back. */
  open?: OpenPages & { flow: number; back: boolean };
  time: number;
  dt: number;
}

/** How the book is held under your eyes, by what it is open for. */
interface Hold {
  x: number;
  y: number;
  z: number;
  size: number;
  tilt: number;
  shade: number;
  lit: number;
}

const clamp = (v: number, m: number): number => Math.max(-m, Math.min(m, v));

/** What the runes linked make so far, in words and colours. */
interface Made {
  title: string;
  note: string;
  cost: number;
  core: Rgb;
  hues: readonly Rgb[];
}
function madeOf(links: readonly RuneId[]): Made {
  const got = links.length ? composeSpell(CONTENT, links) : null;
  if (got?.ok) {
    const s = got.spell;
    return { title: s.name, note: `${s.cost} aether · ${(s.channel / 20).toFixed(1)} s to cast`, cost: s.cost, ...spellHues(links) };
  }
  return { title: '', note: got ? got.problem : '', cost: 0, ...spellHues(links) };
}

export class ViewRunes {
  private readonly show = new RuneShow();
  private lens = { fov: 60, aspect: 1.6 };
  private made: Made = madeOf([]);
  private madeKey = '';
  private readonly pts: WarpPoints = { tip: { x: 0, y: 0 }, mid: { x: 0, y: 0 } };
  private readonly grip = { curl: [0.9, 0.93, 0.95, 0.97], spread: 0, thumb: 0.9 };
  private readonly drawing = { curl: [0, 0, 0, 0], spread: 0, thumb: 0 };
  private lean = { x: 0, y: 0 };
  private penAt = { x: 0, y: 0 };
  private penV = { x: 0, y: 0 };
  private hand = 0;
  /** The pages last shown (kept while the book shuts on them), and the row that was on the left one. */
  private pages: SpellPagesView | null = null;
  private turned = -1;
  /** How it is held, on its way to how what it is open for wants it, and where you looked last. */
  private hold: Hold | null = null;
  private spread: OpenPages | null = null;
  private pose: MapPose | null = null;
  private yaw = 0;
  /** This frame's drawing in the air, or null with the book down. */
  layout: RuneLayout | null = null;

  /** How far up the book is (0..1). */
  get up01(): number {
    return this.show.busy ? Math.max(0, Math.min(1, this.show.up)) : 0;
  }
  /** How far up the hand that draws is (0..1): what it held is out of its way. */
  get hand01(): number {
    return this.hand > 0.02 ? this.hand : 0;
  }
  /** True while the book is in the other hand (that hand does nothing else). */
  get busy(): boolean {
    return this.show.busy;
  }

  draw(vp: Surface, e: Entity, f: ViewFrame, hands: ViewmodelDef['hands'], focal: number, light: Rgb, moved: P3, look: ArmLook, lone: 'left' | 'right' | null = null): void {
    const show = this.show;
    if (f.runes) this.lens = { fov: f.runes.fov, aspect: f.runes.aspect };
    const pages = f.runes?.pages ?? null;
    show.step(f.runes?.view ?? null, f.dt, !!e.actor?.sheet.channel, pages ? 'read' : f.runes?.map ? 'map' : f.runes?.pour ? 'pour' : null);
    const pour = show.phase === 'pour' ? (f.runes?.pour ?? null) : null;
    if (pour) show.pour(pour.flow, pour.back, f.dt);
    this.held(hands.read, f, pour?.flow ?? 0);
    if (pages) this.pages = pages;
    else if (show.phase !== 'shut') this.pages = null;
    const read = this.pages;
    const drawing = show.phase === 'open' || show.phase === 'read';
    this.hand += ((drawing ? 1 : 0) - this.hand) * (1 - Math.exp(-f.dt * (drawing ? S.hand.in : S.hand.out)));
    const v = show.view;
    if (!show.busy || !v) {
      this.layout = null;
      this.lean = { x: 0, y: 0 };
      return;
    }
    const links = read ? (read.rows[read.shown] ?? []) : v.links;
    if (read && read.shown !== this.turned && show.phase === 'read') show.touch();
    this.turned = read?.shown ?? -1;
    const key = spellKey(links);
    if (key !== this.madeKey) {
      this.madeKey = key;
      this.made = madeOf(links);
    }
    // The book leans after the pen, a little late.
    const want = !drawing ? { x: 0, y: 0 } : read ? { x: read.pen.x, y: -read.pen.y } : v.pen;
    const late = 1 - Math.exp(-f.dt * S.lean.rate);
    const by = read ? PAGES.pen.lean : S.lean.by;
    this.lean.x += (clamp(want.x * by, S.lean.most) - this.lean.x) * late;
    this.lean.y += (clamp(want.y * by, S.lean.most) - this.lean.y) * late;
    const book = this.book(vp, hands, focal, light, moved, look, lone === 'right' ? -1 : 1);
    this.layout = this.place(e, f, book);
    const p = this.pose;
    if (p && p.k > 0) {
      const lens = camBasis(0, 0, this.lens.fov, this.lens.aspect);
      const turn = Math.atan2(Math.sin(f.yaw - this.yaw), Math.cos(f.yaw - this.yaw)) / Math.max(f.dt, 1 / 240);
      this.layout.map = { ...p, lens, north: mapView(p, f.yaw, lens).at([0, -M.north * BOOK_MAP.radius, 0]), turn, labels: [] };
    }
    if (pour && this.spread) this.layout.open = { ...this.spread, ...pour };
    this.yaw = f.yaw;
    if (read) {
      const core = legible(this.made.core);
      Object.assign(this.layout, { pages: placePages(read, show, e, book, f.time, f.dt), pen: drawing ? read.pen : null, core, edge: this.made.core, hues: this.made.hues, low: false });
    }
    // One hand has enough to do with the book: the runes follow the look alone.
    if (!lone) this.pen(vp, hands, focal, light, look, f.dt);
  }

  /** Under the small map it faces you as you look down and sinks, lying back, as you look up; while the full one streams it is held out low, shaking with the flow. */
  private held(R: ViewmodelDef['hands']['read'], f: ViewFrame, flow: number): void {
    const phase = this.show.phase;
    if (phase === 'shut' || phase === 'down' || phase === 'open') {
      if (phase === 'down') this.hold = null;
      return;
    }
    let to: Hold = { x: R.x, y: R.y, z: R.z, size: R.size, tilt: Math.PI / 2, shade: PAGES.swing.shade, lit: 0.18 };
    if (phase === 'map') {
      const q = mapFacing(Math.asin(clamp(camBasis(f.yaw, f.pitch, this.lens.fov, 1).fwd[2], 1)));
      const of = (a: number, b: number): number => a + (b - a) * q;
      to = { x: of(M.up.x, M.down.x), y: of(M.up.y, M.down.y), z: M.z, size: M.size, tilt: of(M.tilt.up, M.tilt.down), shade: M.shade, lit: 0.05 };
    } else if (phase === 'pour') {
      const by = M.pour.shake * (0.25 + flow);
      to = { ...M.pour, x: M.pour.x + Math.sin(f.time * 71) * by, y: M.pour.y + Math.sin(f.time * 57 + 1) * by, shade: 1, lit: 0.12 };
    }
    const h = this.hold;
    const k = 1 - Math.exp(-f.dt * (phase === 'pour' ? 40 : M.tilt.rate));
    this.hold = h ? { x: h.x + (to.x - h.x) * k, y: h.y + (to.y - h.y) * k, z: h.z + (to.z - h.z) * k, size: h.size + (to.size - h.size) * k, tilt: h.tilt + (to.tilt - h.tilt) * k, shade: h.shade + (to.shade - h.shade) * k, lit: h.lit + (to.lit - h.lit) * k } : to;
  }

  /** `m`: 1 with the book in the left hand, -1 in the right. Covers and leaves swung on the spine, and the hand that holds it. Returns the pages' middle (screen heights from the middle of the view). */
  private book(vp: Surface, hands: ViewmodelDef['hands'], focal: number, light: Rgb, moved: P3, look: ArmLook, m: number): P2 {
    const { show } = this;
    const def = hands.book;
    const u = show.up;
    const back = show.recoil;
    const H = vp.height;
    const at = (a: number, b: number): number => a + (b - a) * u;
    // Held out to be drawn in, or brought under your eyes to be read.
    const r = show.reading;
    const by = { ...hands.read, ...(this.hold ?? { tilt: Math.PI / 2, shade: PAGES.swing.shade, lit: 0.18 }) };
    const near = (a: number, b: number): number => a + (b - a) * r;
    const p = { x: at(def.from.x, near(def.to.x, by.x)) * m + moved.x + this.lean.x, y: at(def.from.y, near(def.to.y, by.y)) + moved.y + this.lean.y - back * 0.7, z: Math.max(0.16, at(def.from.z, near(def.to.z, by.z)) - back) };
    const sc = (focal * H) / p.z;
    const side = near(def.size, by.size) * sc;
    const angle = near(def.lean + u * def.tip, by.lean) * m + this.lean.x * 3 - back * 2.5;
    const [s, c] = [Math.sin(angle), Math.cos(angle)];
    const mid = (LEAF.foot + LEAF.head) / 2;
    const mx = vp.width / 2 + p.x * sc;
    const my = H / 2 - p.y * sc;
    const middle = { x: (mx - vp.width / 2) / H, y: (my - H / 2) / H };
    // Shut, all of it lies to the right of the spine: the spine moves over so the book stays where it is.
    const over = (side * LEAF.wide * (1 - Math.max(0, Math.min(1, show.open)))) / 2;
    const cx = mx - c * over;
    const cy = my - s * over;
    if (cy - side > H) return middle;
    const { cover, leaf, page: clear } = bookArt();
    const lies = Math.PI / 2 + (by.tilt - Math.PI / 2) * Math.max(0, Math.min(1, r));
    // A page lying back is seen as it truly would be: `deep` is how much farther each part of it is along the spine.
    const deep = (side / sc / p.z) * Math.cos(lies);
    const taper = by.taper * Math.max(0, r) + (deep / (1 - deep * mid)) * LEAF.head;
    const wide = 1 + (taper / LEAF.head) * mid;
    const long = Math.sin(lies);
    this.spread = { ...middle, z: p.z, w: (LEAF.wide * side * 0.8) / H, h: ((LEAF.head - LEAF.foot) * side * 0.4) / H, tilt: lies };
    this.pose = show.risen > 0 ? { ...middle, r: (M.radius * side) / H, tilt: lies, k: show.risen } : null;
    const shade = 1 - (1 - by.shade) * Math.max(0, Math.min(1, r)) * Math.max(0, Math.min(1, show.open));
    const glow = this.made.core;
    const lit = by.lit * Math.min(1, Math.max(0, show.open)) + 0.5 * show.pulse;
    // `turn` 0 lies on the right, 1 has swung over to the left; edge on (a half) it stands toward you, so it looks taller.
    const page = (art: HeldSprite, turn: number, dim: number): void => {
      const a = (0.12 + turn * 0.76) * Math.PI;
      const near = 1 + 0.16 * Math.sin(a);
      const foot = mid * near;
      const k = dim * shade * (0.72 + 0.28 * Math.abs(Math.cos(a)));
      const shine = art === cover ? 0 : lit;
      blitWarped(vp, art, { x: cx - s * side * foot * long * wide, y: cy + c * side * foot * long * wide, side: side * wide, angle, along: near * long * wide, across: Math.cos(a) * near, shear: 0, taper, r: light.r * k + (glow.r / 255) * shine, g: light.g * k + (glow.g / 255) * shine, b: light.b * k + (glow.b / 255) * shine, flare: 0 }, this.pts);
    };
    const open = Math.max(0, Math.min(1.06, show.open));
    const n = PAGES.leaves.n;
    const over01 = (i: number): number => (r > 0.02 ? show.leaf(i) : 0);
    const read = over01(n - 1) >= 1;
    page(over01(0) > 0 ? clear : leaf, 0, 1);
    // The cover goes first and the leaves flutter after it.
    const turns = [open, ...[0.16, 0.34, 0.52].map((late) => Math.max(0, Math.min(1, (open - late) / (1 - late))) * (0.96 - late * 0.12))];
    for (let i = turns.length - 1; i >= 0; i--) if ((turns[i] as number) < 0.5) page(i ? leaf : cover, turns[i] as number, 0.95);
    turns.forEach((t, i) => t >= 0.5 && page(read ? clear : i || open > 0.98 ? leaf : cover, t, 0.95));
    // Leaves turn over on the way to the pages, the last of them clear.
    if (!read) for (const left of [false, true]) for (let i = 0; i < n; i++) {
      const q = left ? i : n - 1 - i;
      const t = over01(q) * open;
      if (t > 0 && t < 0.5 !== left) page(t < 0.5 || q < n - 1 ? leaf : clear, t, 0.97);
    }
    if (open > 0.3) glowDisc(vp, cx, cy - side * 0.06, side * (0.3 + 0.12 * show.pulse), glow.r, glow.g, glow.b, 0.2 * open + 0.45 * show.pulse);
    // The hand closes round the spine's foot, thumb over the pages.
    const foot = LEAF.foot + 0.05;
    const down = (side * long * (mid - foot) * wide) / (1 + (taper / LEAF.head) * foot);
    const [hx, hy] = [cx - s * down, cy + c * down];
    drawHand(vp, { at: { x: (hx - vp.width / 2) / sc, y: (H / 2 - hy) / sc, z: p.z }, sx: hx, sy: hy, side: -m, look, r: light.r, g: light.g, b: light.b, grip: { axis: { x: s, y: c, z: 0 }, def: hands.grips.default }, shape: this.grip, scale: S.hand.scale });
    return middle;
  }

  /** The right hand with its finger on the pen, leaning into the stroke; it curls shut and drops as the book closes. */
  private pen(vp: Surface, hands: ViewmodelDef['hands'], focal: number, light: Rgb, look: ArmLook, dt: number): void {
    const pen = this.layout?.pen;
    if (pen) {
      const k = 1 - Math.exp(-dt * 14);
      const rate = 1 / Math.max(dt, 1 / 240);
      this.penV.x += ((this.hand > 0.5 ? (pen.x - this.penAt.x) * rate : 0) - this.penV.x) * k;
      this.penV.y += ((this.hand > 0.5 ? (pen.y - this.penAt.y) * rate : 0) - this.penV.y) * k;
      this.penAt = { x: pen.x, y: pen.y };
    }
    const u = this.hand01;
    if (!u) return;
    const H = vp.height;
    const z = S.hand.z - 0.1 * (1 - u);
    const h = hands.size * S.hand.scale;
    const lean = (v: number): number => clamp(v * S.hand.drag, S.hand.most);
    const g = hands.gestures.draw;
    const fingers = { x: g.fingers.x + lean(this.penV.x), y: g.fingers.y - lean(this.penV.y), z: g.fingers.z };
    mixShape(this.drawing, hands.shapes.fist, hands.shapes.point, Math.min(1, u * 1.2));
    // `at` is the knuckles' middle for drawHand; the index finger stands off to its side.
    const f = gestureFrame(fingers, g.back, 1);
    const off = 0.62 * h;
    const tip = { x: (this.penAt.x / focal) * z + 0.12 * (1 - u), y: (-this.penAt.y / focal) * z - 0.5 * (1 - u) };
    const at = { x: tip.x - f.x.x * off, y: tip.y - f.x.y * off, z: z - f.x.z * off };
    const sc = (focal * H) / at.z;
    drawHand(vp, { at, sx: vp.width / 2 + at.x * sc, sy: H / 2 - at.y * sc, side: 1, look, r: light.r, g: light.g, b: light.b, gesture: { ...g, fingers }, hook: { y: -2, z: 0 }, shape: this.drawing, scale: S.hand.scale });
    if (pen) glowDisc(vp, vp.width / 2 + pen.x * H, H / 2 + pen.y * H, H * 0.05, this.made.core.r, this.made.core.g, this.made.core.b, 0.5 * u);
  }

  /** Each rune hangs where it was set round your gaze (it stays put in the world if you are turned), or is on its way out of the book or home. */
  private place(e: Entity, f: ViewFrame, book: P2): RuneLayout {
    const show = this.show;
    const v = show.view as NonNullable<typeof show.view>;
    const { fov, aspect } = this.lens;
    const from = camBasis(v.yaw, v.pitch, fov, aspect);
    const cam = camBasis(f.yaw, f.pitch, fov, aspect);
    const at = (ox: number, oy: number): P2 => {
      const [tx, ty] = [Math.tan(ox), Math.tan(oy)];
      const d = [0, 1, 2].map((i) => (from.fwd[i] as number) + (from.right[i] as number) * tx + (from.up[i] as number) * ty);
      const dot = (b: readonly number[]): number => (d[0] as number) * (b[0] as number) + (d[1] as number) * (b[1] as number) + (d[2] as number) * (b[2] as number);
      const z = Math.max(0.05, dot(cam.fwd));
      return { x: dot(cam.right) / z / cam.tanY / 2, y: -dot(cam.up) / z / cam.tanY / 2 };
    };
    const n = v.spots.length;
    const where = new Map<RuneId, P2>();
    const runes = v.spots.map((s, i): RuneSeen => {
      const { k, turn } = show.out(i, n, s.rune);
      const [c, sn] = [Math.cos(turn), Math.sin(turn)];
      const q = at(s.x * c - s.y * sn, s.x * sn + s.y * c);
      const p = { x: book.x + (q.x - book.x) * k, y: book.y + (q.y - book.y) * k };
      where.set(s.rune, p);
      const join = v.links.lastIndexOf(s.rune);
      const def = CONTENT.runes[s.rune];
      return { ...p, rune: s.rune, glyph: def?.glyph ?? '', name: def?.name ?? s.rune, c: legible(runeColour(s.rune)), k: Math.max(0, k), linked: join >= 0, over: show.phase === 'open' && s.rune === v.over, flash: join >= 0 ? Math.max(0, 1 - (show.joined[join] ?? 1) / S.ring.pulse) : 0 };
    });
    const spread = show.spread;
    const mid = at(0, 0);
    const m = this.made;
    const low = m.cost > (e.actor?.sheet.mana ?? 0);
    const open = show.phase === 'open';
    return {
      runes,
      line: v.links.map((id) => where.get(id)).filter((p): p is P2 => !!p),
      pen: open ? at(v.pen.x, v.pen.y) : null,
      ring: { x: book.x + (mid.x - book.x) * spread, y: book.y + (mid.y - book.y) * spread, r: (Math.tan(v.radius) / cam.tanY / 2) * spread, k: Math.max(0, Math.min(1, spread)), spin: show.spin },
      pulse: show.pulse,
      slam: show.slammed >= 0 ? Math.max(0, 1 - show.slammed / 0.22) : 0,
      book,
      core: legible(low ? WARN : m.core),
      edge: low ? WARN : m.core,
      hues: low ? [WARN] : m.hues,
      title: open ? m.title : '',
      note: open ? (low ? `${m.note}, you hold too little` : m.note) : '',
      low,
      time: f.time,
      dt: f.dt,
    };
  }
}
