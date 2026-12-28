// The magic circles on the ground under everyone, traveller or not, drawing or gathering a spell: who has one, how far it has grown, what is written in it
import type { Entity, RuneId, SimState, SpellId } from '../../types';
import { CONTENT, spellFor, spellKey } from '../../content';
import { RUNE_SHOW } from '../../content/runeShow';
import { INK, spellHues, type Rgb } from './runeColour';

export interface GroundCircle {
  x: number;
  y: number;
  z: number;
  /** 0 not there .. 1 grown; `fold` 1 whole .. 0 drawn in to the feet. */
  grown: number;
  fold: number;
  spin: number;
  /** Seconds since a rune was linked. */
  since: number;
  links: readonly RuneId[];
  core: Rgb;
  /** The elements' colours it runs through. */
  hues: readonly Rgb[];
}
interface Kept extends GroundCircle {
  key: string;
  on: boolean;
}

const known = new Map<SpellId, readonly RuneId[]>();
function runesOf(spell: SpellId): readonly RuneId[] {
  let r = known.get(spell);
  if (!r) known.set(spell, (r = spellFor(CONTENT, spell)?.runes ?? []));
  return r;
}

export class RuneCircles {
  private readonly kept = new Map<number, Kept>();
  readonly list: GroundCircle[] = [];

  /** `own`: what you are drawing now (your own is not kept waiting for the world to say so). */
  collect(state: SimState, ownId: number | null, own: readonly RuneId[] | null, eye: { x: number; y: number }, at: (e: Entity) => { x: number; y: number; z: number }, dt: number): void {
    const F = RUNE_SHOW.feet;
    for (const k of this.kept.values()) k.on = false;
    for (const [pid, e] of state.entities) {
      const sheet = e.actor?.sheet;
      if (!sheet || e.dead) continue;
      const gathers = sheet.channel?.spell;
      const links = (pid === ownId ? own : sheet.drawing) ?? (gathers ? runesOf(gathers) : null);
      if (!links) continue;
      const p = at(e);
      if (Math.hypot(p.x - eye.x, p.y - eye.y) > F.far) continue;
      let c = this.kept.get(pid);
      // Its runes go from drawn to gathering: the circle that began to fold opens again rather than starting over.
      if (c && c.fold < 1 && c.key === spellKey(links)) c.fold = 1;
      if (!c || c.fold < 1) this.kept.set(pid, (c = { ...p, grown: 0, fold: 1, spin: c?.spin ?? 0, since: 9, links, core: INK, hues: [INK], key: '', on: true }));
      c.on = true;
      const key = spellKey(links);
      if (key !== c.key) {
        if (links.length > c.links.length || !c.key) c.since = 0;
        c.key = key;
        c.links = [...links];
        Object.assign(c, spellHues(links));
      }
    }
    this.list.length = 0;
    for (const [id, c] of this.kept) {
      c.since += dt;
      if (c.on) c.grown = Math.min(1, c.grown + dt / F.grow);
      else if ((c.fold -= dt / F.fold) <= 0) {
        this.kept.delete(id);
        continue;
      }
      c.spin += dt * (F.spin + c.links.length * F.perLink) * (c.on ? 1 + 2 * Math.max(0, 1 - c.since * 2) : 8);
      const e = state.entities.get(id);
      if (e) Object.assign(c, at(e));
      this.list.push(c);
    }
    this.list.sort((a, b) => Math.hypot(a.x - eye.x, a.y - eye.y) - Math.hypot(b.x - eye.x, b.y - eye.y));
    this.list.length = Math.min(this.list.length, F.most);
  }
}
