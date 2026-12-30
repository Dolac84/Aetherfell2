// Making sounds: the strokes of anyone working a recipe close by (read from state, in step with the work), the finish with the made thing or piece knocking into the pack, and a piece landing where it is placed
import type { DamageKind, Entity, SimEvent, SimState } from '../types';
import { CONTENT, madeMaterial, placesInWorld, workMaterials } from '../content';
import { fatigue, gulp, jit, rnd, strike } from './sfx';
import type { GameAudio } from './gameAudio';
import { asItem, asStuff } from './struck';
import { bodiesNear } from '../nearby';


/** How a tool kind strikes: the way of the first held form that gathers with it (an axe chops with its edge). */
const toolBlow = (tool: string | undefined): DamageKind | undefined => (tool ? Object.values(CONTENT.gear.forms).find((f) => f.tool === tool)?.weapon?.kind : undefined);

export class WorkSounds {
  /** The last stroke heard of each worker's work: recipe and stroke number. */
  private heard = new Map<number, string>();

  update(a: GameAudio, state: SimState, me: Entity): void {
    const e = a.e;
    if (!e) return;
    const every = CONTENT.rules.crafting.stroke;
    const seen = new Map<number, string>();
    for (const o of bodiesNear(state, me.pos.x, me.pos.y, 40)) {
      const w = o.actor?.working;
      if (!w || o.dead || Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y) > 40) continue;
      const mark = `${w.recipe}:${Math.floor(w.t / every)}`;
      seen.set(o.id, mark);
      const was = this.heard.get(o.id);
      // The first sight of work under way only sets the count; a stroke sounds each time the count moves on.
      if (was === undefined || was === mark || w.t < every) continue;
      const r = CONTENT.recipes[w.recipe];
      const out = r ? a.at(o.pos.x, o.pos.y, 40, o.z + 1, 0.8) : null;
      if (!r || !out) continue;
      const t = e.now + rnd(0, 0.04);
      const n = a.recent.hit(`work:${o.id}`, t, 0.3);
      const { worked, at } = workMaterials(CONTENT, r, o);
      if (r.at === 'cauldron') {
        // A ladle drawn round the pot: thick bubbles let go, and now and then its bowl knocks the side.
        for (let i = 0; i < 3; i++) gulp(e, out, t + i * jit(0.16, 0.3), 0.07 * fatigue(n), rnd(0, 1));
        if (Math.random() < 0.4) strike(e, out, t + 0.3, 'metal', { strength: 0.12, mass: 25 });
        continue;
      }
      if (r.heat && !at) {
        // Over a fire: a hiss and a spit rather than a blow.
        e.burst(out, t, jit(0.35, 0.3), 0.05 * fatigue(n), 'highpass', jit(3200, 0.2), { attack: 0.03 });
        continue;
      }
      strike(e, out, t, asStuff(worked), { strength: jit(0.3, 0.25) * fatigue(n), mass: 20, weapon: toolBlow(r.tool) });
      // At a workplace every other stroke rings on it too: the anvil under the hammer, the bench under the plane.
      if (at && Math.floor(w.t / every) % 2 === 0) strike(e, out, t + 0.012, asStuff(at), { strength: 0.18, mass: 90 });
    }
    this.heard = seen;
  }

  onEvent(a: GameAudio, ev: SimEvent, localId: number | null): void {
    if ((ev.type !== 'crafted' && ev.type !== 'placed') || !a.e) return;
    const e = a.e;
    const r = CONTENT.recipes[ev.recipe];
    const out = r ? (ev.type === 'placed' ? a.at(ev.x, ev.y, 40, ev.z) : a.at(ev.x, ev.y, 40)) : null;
    if (!r || !out) return;
    const t = e.now;
    const sound = r.makes.item ? asItem(r.makes.item) : asStuff(madeMaterial(CONTENT, r));
    if (ev.type === 'placed') {
      // A piece set in place lands with its weight, and settles with a second, softer knock.
      // A rising kit's course knocks home as timbers and stones do, not with the whole building's weight.
      const mass = ev.course ? 70 : r.makes.thing || r.makes.structure ? 160 : r.makes.ground ? 25 : 60;
      strike(e, out, t, sound, { strength: jit(0.6, 0.15), mass });
      strike(e, out, t + jit(0.07, 0.3), sound, { strength: 0.2, mass: mass * 0.6 });
      return;
    }
    // The last, firmer blow on what was made.
    strike(e, out, t, sound, { strength: 0.55, mass: 40 });
    // Your own: it goes into the pack with a rustle and a little rising chime.
    if (ev.entity === localId && (r.makes.item || placesInWorld(r))) {
      e.burst(e.sfx, t + jit(0.12, 0.2), jit(0.25, 0.2), 0.05, 'bandpass', jit(1800, 0.2), { q: 0.8, attack: 0.04 });
      strike(e, e.sfx, t + 0.18, 'metal', { strength: 0.12, mass: 0.4 });
      strike(e, e.sfx, t + 0.27, 'metal', { strength: 0.1, mass: 0.25 });
    }
  }
}
