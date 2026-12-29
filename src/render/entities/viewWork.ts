// Working a recipe, in first person: the hand rises and comes down on every stroke (in step with its sound), or stirs over a fire.
import { bagOf, TICK_RATE, type Entity, type HandPose, type ViewmodelDef } from '../../types';
import { CONTENT, itemDef, workMaterials } from '../../content';
import { fits } from '../../content/crafting';
import { smooth } from './viewPose';

/**
 * Each stroke of work (`rules.crafting.stroke` ticks) lifts the hand slowly and brings it down fast, landing as the
 * stroke sounds; work over a fire with no workplace (a hiss, not a blow) stirs in a small circle instead. The motion
 * eases in when work starts and out when it ends or pauses (you stepped away from it).
 */
export interface WorkPiece {
  id: string;
  down: number;
  lean: number;
}

export class ViewWork {
  /** How much of the motion shows (0..1). */
  mix = 0;
  private lastT = -1;
  private idle = 0;
  private stroke = -1;
  private phase = 0;
  private stirring = false;
  private stirs = new Map<string, boolean>();

  /** Moves `pose` for the work under way; true on the frame a stroke lands. */
  apply(pose: HandPose, e: Entity, alpha: number, dt: number, def: ViewmodelDef['work']): boolean {
    const w = e.actor?.working;
    const every = Math.max(1, CONTENT.rules.crafting.stroke);
    if (w && w.t !== this.lastT) this.idle = 0;
    else this.idle += dt;
    const on = !!w && this.idle < def.pause;
    this.mix += ((on ? 1 : 0) - this.mix) * (1 - Math.exp(-def.ease * dt));
    let p = this.phase;
    let landed = false;
    if (w) {
      const going = w.t !== this.lastT;
      this.lastT = w.t;
      const at = w.t + (going || this.idle < 0.06 ? alpha : 0);
      p = this.phase = (at % every) / every;
      this.stirring = this.stir(w.recipe, e);
      const n = Math.floor(w.t / every);
      landed = this.stroke >= 0 && n !== this.stroke && on && !this.stirring;
      this.stroke = n;
    } else {
      this.lastT = -1;
      this.stroke = -1;
    }
    if (this.mix < 1e-3) return false;
    const m = smooth(this.mix);
    pose.x += def.place.x * m;
    pose.y += def.place.y * m;
    pose.z += def.place.z * m;
    if (this.stirring) {
      const a = p * Math.PI * 2;
      pose.x += Math.cos(a) * def.stir * m;
      pose.z += Math.sin(a) * def.stir * 0.6 * m;
      pose.roll += Math.sin(a) * def.stir * 3 * m;
      return false;
    }
    // Bounces off the last blow, up to a stop, hangs there gathering, then down ever faster to land on the beat.
    const fall = Math.max(0, (p - def.hang) / (1 - def.hang));
    const over = p > def.rise && fall < 1 ? 0.08 * Math.sin(Math.PI * Math.min(1, (p - def.rise) / Math.max(0.01, def.hang - def.rise + 0.02))) : 0;
    const bounce = p < 0.22 && this.stroke > 0 ? def.bounce * Math.sin((Math.PI * p) / 0.22) : 0;
    const lift = (p < def.rise ? smooth(Math.max(0, p - 0.08) / (def.rise - 0.08)) : 1 - fall ** 3) + over + bounce * (1 - smooth(p / 0.22) * 0.5);
    pose.y += lift * def.lift * m;
    pose.z -= lift * def.back * m;
    pose.pitch -= lift * def.tip * m;
    return landed;
  }

  /** What the other hand holds to be worked: the stuff, then what it is becoming; it gives under each blow and is turned between them. */
  piece(e: Entity, def: ViewmodelDef['work']): WorkPiece | null {
    const w = e.actor?.working;
    const r = w && CONTENT.recipes[w.recipe];
    if (!w || !r || this.stirring) return null;
    const share = w.t / Math.max(1, r.seconds * TICK_RATE);
    const made = r.makes.item;
    if (this.recipe !== w.recipe) {
      this.recipe = w.recipe;
      this.stuff = r.takes.map((t) => bagOf(e).find((s) => fits(CONTENT, t, s.id))?.id ?? t.item).find((id) => id !== undefined) ?? null;
    }
    const id = made && share >= def.piece.shows ? made : this.stuff;
    if (id === null) return null;
    const hit = Math.exp(-this.phase * 9) * (this.stroke > 0 ? 1 : 0);
    const turn = this.stroke + smooth((this.phase - 0.2) / 0.4);
    return { id, down: hit * def.piece.give, lean: def.piece.lean + Math.sin(turn * 2.1) * def.piece.turn };
  }
  private recipe = '';
  private stuff: string | null = null;

  /** The tool the work is done with: out of the bag and in the hand for it, unless it is there already. */
  tool(e: Entity): string | null {
    const kind = this.mix > 0.02 || e.actor?.working ? CONTENT.recipes[e.actor?.working?.recipe ?? this.recipe]?.tool : undefined;
    if (!kind || !e.actor || (e.actor.weapon && itemDef(CONTENT, e.actor.weapon)?.tool === kind)) return null;
    return bagOf(e).find((s) => itemDef(CONTENT, s.id)?.tool === kind)?.id ?? null;
  }

  private stir(recipe: string, e: Entity): boolean {
    let s = this.stirs.get(recipe);
    if (s === undefined) {
      const r = CONTENT.recipes[recipe];
      s = !!r?.heat && !(r && workMaterials(CONTENT, r, e).at);
      this.stirs.set(recipe, s);
    }
    return s;
  }
}
