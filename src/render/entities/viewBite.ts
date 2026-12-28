// How a blow you land meets what it struck, read from what that is (a body that bleeds, or its material soft to hard): the smear the trail drags, what flies off the blade, how the blade bites in while the blow is held and how slowly it cuts on through
import type { HandPose, SimEvent, SimState, ViewmodelDef } from '../../types';
import { CONTENT, thingDef } from '../../content';
import type { ViewMotes } from './viewFx';

type Look = ViewmodelDef['bite']['flesh'];
type Rgb = { r: number; g: number; b: number };

const mixN = (a: number, b: number, t: number): number => a + (b - a) * t;

/** What a struck thing of this hardness (0..1) does to the blade, with its own dust's colour (packed) where it has one. */
function lookOf(bite: ViewmodelDef['bite'], hard: number, colour: number | null): Look {
  const s = bite.soft;
  const h = bite.hard;
  const t = Math.max(0, Math.min(1, hard));
  return {
    colour: colour ?? s.colour,
    smear: colour === null && s.colour === null ? 0 : mixN(s.smear, h.smear, t),
    time: mixN(s.time, h.time, t),
    drops: Math.round(mixN(s.drops, h.drops, t)),
    sparks: Math.round(mixN(s.sparks, h.sparks, t)),
    sink: mixN(s.sink, h.sink, t),
    shake: mixN(s.shake, h.shake, t),
    drag: mixN(s.drag, h.drag, t),
    keep: mixN(s.keep, h.keep, t),
    ring: mixN(s.ring, h.ring, t),
  };
}

const FREE = { drag: 0, keep: 1 };

/** The last blow you landed: what it met, how long ago (s, counted once the blade moves on), and whether its drops have flown. */
export class ViewBite {
  private look: Look | null = null;
  private age = 0;
  private held = 0;
  private flung = true;
  private cut = false;
  private readonly rgb: Rgb = { r: 0, g: 0, b: 0 };

  /** A blow of yours that met something: what it met. Null for anything else. */
  onEvent(e: SimEvent, state: SimState, localId: number): Look | null {
    const bite = CONTENT.viewmodel.bite;
    let look: Look | null = null;
    if (e.type === 'hit' && e.source === localId && e.dir) {
      const t = state.entities.get(e.target);
      const def = t ? thingDef(CONTENT, t.def) : null;
      const mat = def ? CONTENT.materials[def.material] : undefined;
      // Caught on a guard it rings off steel; a body that bleeds takes the edge in; anything else by its material.
      if (e.blocked || e.parried) look = bite.hard;
      else if (def?.bleeds) look = bite.flesh;
      else look = lookOf(bite, mat?.hardness ?? 0.5, mat?.debris?.colour ?? null);
    } else if (e.type === 'strike' && e.source === localId) {
      const mat = CONTENT.materials[e.material];
      look = lookOf(bite, mat?.hardness ?? 1, mat?.debris?.colour ?? null);
    }
    if (!look) return null;
    this.look = look;
    this.age = 0;
    this.held = 0;
    this.flung = false;
    this.cut = true;
    const c = look.colour ?? 0;
    this.rgb.r = (c >> 16) & 255;
    this.rgb.g = (c >> 8) & 255;
    this.rgb.b = c & 255;
    return look;
  }

  /** Time passes: `frozen` while the blow is held (hitstop), when only its hold counts. */
  step(dt: number, frozen: boolean): void {
    if (!this.look) return;
    if (frozen) this.held += dt;
    else this.age += dt;
  }

  /** How much of the trail laid down now is smear (0..1), fading over the look's time. */
  smear(): number {
    const l = this.look;
    if (!l || l.smear <= 0 || l.time <= 0 || this.age >= l.time) return 0;
    return l.smear * (1 - this.age / l.time);
  }

  /** The smear's colour, while there is any. */
  colour(): Rgb | undefined {
    return this.smear() > 0 || (this.look && this.look.smear > 0 && this.age < this.look.time) ? this.rgb : undefined;
  }

  /** The swing under way has met something. */
  get landed(): boolean {
    return this.cut;
  }

  /** What the thing met took from the swing it was struck in, wound up `power` (0..1): its speed, and how much of the follow-through is left it. */
  met(power: number): { drag: number; keep: number } {
    const l = this.cut ? this.look : null;
    if (!l) return FREE;
    return { drag: l.drag, keep: l.keep > 0 ? Math.min(1, l.keep + CONTENT.viewmodel.bite.drive * power) : l.keep * (0.6 + 0.4 * power) };
  }

  /** The swing is done with: its blow no longer slows the next. */
  done(): void {
    this.cut = false;
  }

  /**
   * While the blow is held: the blade presses on into what it met along the way it was moving (`angle`, radians on screen,
   * 0 right, PI/2 down), easing in over the hold, and trembles. Returns how hard it trembles (m), 0 when not held.
   */
  hold(pose: HandPose, frozen: boolean, angle: number): number {
    const l = this.look;
    if (!l || !frozen) return 0;
    const k = 1 - Math.exp(-this.held * 30);
    pose.x += Math.cos(angle) * l.sink * k;
    pose.y -= Math.sin(angle) * l.sink * k;
    pose.z += l.sink * 0.5 * k;
    return l.shake;
  }

  /** Once the blade moves on, what it struck flies off the tip (px) along its way (px/s): drops of it, or sparks off hard things. */
  fling(motes: ViewMotes, tipX: number, tipY: number, vx: number, vy: number, H: number): void {
    const l = this.look;
    if (!l || this.flung || this.age <= 0) return;
    this.flung = true;
    if (l.drops > 0 && l.colour !== null) motes.fling(tipX, tipY, vx, vy, l.drops, 'drop', this.rgb, H);
    if (l.sparks > 0) motes.fling(tipX, tipY, vx * 0.4, vy * 0.4, l.sparks, 'spark', { r: 255, g: 210, b: 140 }, H);
  }
}
