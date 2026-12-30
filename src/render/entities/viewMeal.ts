// Eating, drinking and reading in first person, while it is really done (actor.using): bites on the beat others see and hear, a flask that empties, a scroll that shakes
import type { Entity, SimEvent, ViewmodelDef } from '../../types';
import { CONTENT, itemDef } from '../../content';
import { actTime } from '../../content/beats';
import { HAND_FEEL, MEAL } from '../../content/handDeeds';
import type { Surface } from '../vfx/glow';
import { mixShape } from './handRig';
import { VIEW_ART, alongOf, heldSprite, type HeldSprite } from './spriteWarp';
import { drawFree, type HandLit } from './viewThing';
import { smooth } from './viewPose';
import type { ViewLunge } from './viewLunge';
import type { ViewMotes } from './viewFx';
import type { ViewFrame } from './viewFrame';

type Point = { x: number; y: number; z: number };
type Kind = 'food' | 'potion' | 'read';
const AXES = ['x', 'y', 'z'] as const;
const solid = (c: number | undefined): boolean => (c ?? 0) >>> 24 >= 128;

export class ViewMeal {
  private item: string | null = null;
  private kind: Kind = 'food';
  private channel = 1;
  /** Seconds since it was used up (-1: not yet), and since it was begun. */
  private done = -1;
  private age = 0;
  private bites = 0;
  private sinceBite = 9;
  private gulps = 0;
  private readonly at: Point = { ...MEAL.low };
  private readonly vel: Point = { x: 0, y: 0, z: 0 };
  private lean = 0;
  private readonly shape = { curl: [0.9, 0.9, 0.9, 0.9], spread: 0, thumb: 0.9 };
  private pic: HeldSprite | null = null;
  private colour = { r: 0, g: 0, b: 0 };
  private crumbs = false;
  private dust = false;

  get busy(): boolean {
    return this.item !== null;
  }

  onEvent(e: SimEvent, localId: number): void {
    if (e.type !== 'consumed' || e.entity !== localId) return;
    // A thing gone at a swallow, with no time taken over it, is still seen to be.
    if (this.item !== e.item) this.begin(e.item);
    if (this.item) this.done = 0;
  }

  drop(): void {
    this.item = null;
  }

  private begin(id: string): void {
    const def = itemDef(CONTENT, id);
    if (!def) return;
    this.item = id;
    this.kind = def.category === 'food' ? 'food' : def.category === 'potion' ? 'potion' : 'read';
    this.channel = Math.max(1, def.channel ?? 1);
    this.done = -1;
    this.age = this.bites = this.gulps = 0;
    this.sinceBite = 9;
    Object.assign(this.at, MEAL.low);
    Object.assign(this.vel, { x: 0, y: 0, z: 0 });
    this.lean = MEAL.lean;
    const s = heldSprite(id, def);
    this.pic = { ...s, px: s.px.slice() };
    let [r, g, b, n] = [0, 0, 0, 0];
    for (const c of s.px) if (solid(c)) (r += c & 255), (g += (c >>> 8) & 255), (b += (c >>> 16) & 255), n++;
    this.colour = { r: r / Math.max(1, n), g: g / Math.max(1, n), b: b / Math.max(1, n) };
  }

  step(e: Entity, f: ViewFrame, dt: number, lunge: ViewLunge): void {
    const u = e.actor?.using;
    if (u && (u.item !== this.item || this.done >= 0)) this.begin(u.item);
    if (!this.item) return;
    const M = MEAL;
    this.age += dt;
    // Broken off: it is snatched down.
    if (!u && this.done < 0) {
      this.done = 9;
      lunge.jolt({ pitch: -M.nod.bite, up: -0.3 });
    }
    if (this.done >= 0) this.done += dt;
    let to: Point = M.low;
    let lean = M.lean;
    let shake = 0;
    if (this.kind === 'food') to = this.eat(e, f, dt, lunge);
    else if (this.kind === 'potion') {
      const end = M.drink.gulps * M.drink.gulp;
      const share = this.done >= 0 ? 1 : ((u?.t ?? 0) + f.alpha) / this.channel;
      const tip = smooth((share - 0.3) / 0.7);
      const on = this.done < end;
      if (on) to = share < 0.15 ? M.hold : M.drink.at;
      lean += on ? M.drink.tip * tip : 0;
      if (on) lunge.jolt({ pitch: M.drink.back * tip * HAND_FEEL.lunge.stiff * dt });
      if (this.done >= 0 && on && this.gulps < M.drink.gulps && this.done >= this.gulps * M.drink.gulp) {
        this.gulps++;
        this.vel.y += 0.25;
        lunge.jolt({ pitch: M.nod.gulp, up: -0.12 });
      }
      if (this.done > end + 0.35) this.item = null;
    } else {
      const share = this.done >= 0 ? 1 : ((u?.t ?? 0) + f.alpha) / this.channel;
      to = this.done < 0 ? { ...M.read, y: M.read.y + Math.sin(this.age * 1.7) * 0.004 } : this.done < 0.12 ? { ...M.read, y: M.read.y + 0.05 } : M.low;
      // It takes hold of you more and more, and is gone.
      shake = this.done < 0 ? 0.0065 * share * share : 0;
      lean = 0.05;
      if (this.done >= 0 && this.done < 9 && this.pic) (this.dust = true), (this.pic = null);
      if (this.done > 0.5) this.item = null;
    }
    if (this.done >= 9.3) this.item = null;
    const k = M.follow;
    for (let left = dt; left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      for (const a of AXES) {
        this.vel[a] += ((to[a] - this.at[a]) * k - 1.7 * this.vel[a]) * k * h;
        this.at[a] += this.vel[a] * h;
      }
    }
    if (shake) {
      this.at.x += Math.sin(f.time * 61) * shake * 0.5;
      this.at.y += Math.sin(f.time * 47 + 1) * shake * 0.5;
    }
    this.lean += (lean - this.lean) * (1 - Math.exp(-14 * dt));
  }

  private eat(e: Entity, f: ViewFrame, dt: number, lunge: ViewLunge): Point {
    const M = MEAL;
    this.sinceBite += dt;
    for (const c of M.nod.chews) if (this.sinceBite >= c && this.sinceBite - dt < c) lunge.jolt({ pitch: -M.nod.chew, up: -0.05 });
    if (this.done >= 0) {
      // The last of it goes in whole.
      if (this.done < 0.14) return M.mouth;
      if (this.pic && this.done < 9) {
        this.pic = null;
        this.bite(lunge);
      }
      if (this.done > 0.75) this.item = null;
      return M.low;
    }
    const act = e.actor?.act;
    const row = CONTENT.postures.eat;
    const pace = row?.pace ?? 0.9;
    const since = act?.stance === 'eat' ? act.since : 0;
    const tick = act?.stance === 'eat' && f.tick !== undefined ? f.tick + f.alpha : since + (e.actor?.using?.t ?? 0) + f.alpha;
    const q = actTime(since, tick) / pace - (row?.beat?.at ?? 0.4);
    const n = Math.max(0, Math.floor(q) + 1);
    if (n > this.bites) {
      if (this.age > 0.2) this.bite(lunge);
      this.bites = n;
    }
    // The hand leads the beat by what it lags behind its mark.
    const ahead = q + 1.7 / M.follow / pace;
    const ph = ahead - Math.floor(ahead);
    if (ph > M.beat.up || (ph < M.beat.bite && this.bites > 0)) return M.mouth;
    // Torn away: down and out past where it is held, and back.
    if (ph < M.beat.off && this.bites > 0) return { x: M.hold.x * 1.35, y: M.hold.y - 0.045, z: M.hold.z + 0.03 };
    return M.hold;
  }

  private bite(lunge: ViewLunge): void {
    this.sinceBite = 0;
    this.crumbs = true;
    lunge.jolt({ pitch: -MEAL.nod.bite, up: -0.1, ahead: 0.12 });
    const px = this.pic?.px;
    if (!px) return;
    // Out of what is left, off the end nearest the mouth: a round piece, never the last.
    let [n, best, bx, by] = [0, -9, 0, 0];
    for (let i = 0; i < px.length; i++) {
      if (!solid(px[i])) continue;
      n++;
      const [x, y] = [i % VIEW_ART, Math.floor(i / VIEW_ART)];
      const far = alongOf(x, y) + (this.bites % 2 ? 0.25 : -0.25) * ((x + y) / VIEW_ART - 1);
      if (far > best) (best = far), (bx = x), (by = y);
    }
    const meals = Math.max(1, (this.channel / 20 / (CONTENT.postures.eat?.pace ?? 0.9)) | 0);
    const r = Math.sqrt((n * MEAL.eaten * 1.6) / Math.max(1, meals - this.bites) / Math.PI);
    for (let i = 0; i < px.length; i++) {
      const [dx, dy] = [(i % VIEW_ART) - bx, Math.floor(i / VIEW_ART) - by];
      const edge = r * (1 + 0.12 * Math.sin(Math.atan2(dy, dx) * 5 + this.bites));
      if (dx * dx + dy * dy < edge * edge) px[i] = 0;
    }
  }

  draw(vp: Surface, lit: HandLit, def: ViewmodelDef['hands'], focal: number, moved: Point, hand: number, motes: ViewMotes): void {
    if (!this.item) return;
    const H = vp.height;
    const at = { x: this.at.x * hand + moved.x, y: this.at.y + moved.y, z: this.at.z + moved.z };
    const closed = this.pic ? 'grip' : 'rest';
    mixShape(this.shape, this.shape, def.shapes[closed], 0.25);
    const size = MEAL.size * (this.kind === 'read' ? 1.7 : 1);
    const p = drawFree(vp, { at, side: -hand, gesture: def.gestures.hold, shape: this.shape, ...(this.pic ? { thing: { id: this.item, size, lean: this.lean * hand, sprite: this.pic, over: this.kind === 'read' ? size * 0.35 : size * 0.32 } } : {}) }, lit, def, focal);
    const c = { r: this.colour.r * lit.r, g: this.colour.g * lit.g, b: this.colour.b * lit.b };
    if (this.crumbs) for (let i = 0; i < MEAL.crumbs; i++) motes.fling(p.x + (Math.random() - 0.5) * H * 0.03, p.y - H * 0.02, (Math.random() - 0.5) * H * 0.35, H * 0.12, 1, 'drop', c, H);
    if (this.dust) for (let i = 0; i < 14; i++) motes.fling(p.x + (Math.random() - 0.5) * H * 0.2, p.y + (Math.random() - 0.5) * H * 0.2, (Math.random() - 0.5) * H * 0.5, -H * 0.3, 1, 'spark', this.colour, H);
    this.crumbs = this.dust = false;
  }
}
