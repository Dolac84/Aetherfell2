// Making seen: a puff of what is worked at the hands on each stroke of anyone working close by (in step with its sound), a glint when it is done, and a settling puff where a piece is placed
import type { BurstDef, SimEvent, SimState } from '../../types';
import { CONTENT, itemDef, madeMaterial, pieceOf, placesInWorld, workMaterials } from '../../content';
import { fx } from './particleKinds';
import type { MoteSink } from './thingEmitters';
import { bodiesNear } from '../../nearby';

/** Metres in front and above the feet where the hands work. */
const HANDS = { ahead: 0.55, up: 0.9, own: 1.1, range: 50 } as const;

const tint = (d: BurstDef, colour: number | undefined): BurstDef => (colour === undefined ? d : { ...d, colour, colourTo: d.colourTo ?? colour });

export class WorkDust {
  private seen = new Map<number, string>();

  emit(out: MoteSink, state: SimState, camX: number, camY: number): void {
    const every = CONTENT.rules.crafting.stroke;
    const now = new Map<number, string>();
    for (const o of bodiesNear(state, camX, camY, HANDS.range)) {
      const w = o.actor?.working;
      const d0 = Math.hypot(o.pos.x - camX, o.pos.y - camY);
      if (!w || o.dead || d0 > HANDS.range) continue;
      const mark = `${w.recipe}:${Math.floor(w.t / every)}`;
      now.set(o.id, mark);
      const was = this.seen.get(o.id);
      const r = CONTENT.recipes[w.recipe];
      if (!r || was === undefined || was === mark || w.t < every) continue;
      const m = CONTENT.materials[workMaterials(CONTENT, r, o).worked];
      const d = tint(fx('workDust'), m?.debris?.colour);
      // Motes at your own eye are faded out: yours (the body the eye is in) fly up a little farther ahead.
      const ahead = d0 < 0.6 ? HANDS.own : HANDS.ahead;
      const [x, y, z] = [o.pos.x + Math.cos(o.angle) * ahead, o.pos.y + Math.sin(o.angle) * ahead, o.z + HANDS.up];
      for (let i = 0; i < d.count; i++) out.one(d, x, y, z, (Math.random() - 0.5) * d.speed, (Math.random() - 0.5) * d.speed, Math.random() * d.speed);
    }
    this.seen = now;
  }

  onEvent(out: MoteSink, e: SimEvent, state: SimState, localId: number | null): void {
    if (e.type !== 'crafted' && e.type !== 'placed') return;
    const r = CONTENT.recipes[e.recipe];
    const who = state.entities.get(e.entity);
    if (!r || !who) return;
    const stuff = CONTENT.materials[madeMaterial(CONTENT, r)]?.debris?.colour;
    const made = r.makes.item ? itemDef(CONTENT, r.makes.item)?.tint : placesInWorld(r) ? (itemDef(CONTENT, pieceOf(e.recipe))?.tint ?? stuff) : stuff;
    const d = fx('crafted');
    const glint: BurstDef = made === undefined ? d : { ...d, colourTo: made };
    const ahead = e.entity === localId ? HANDS.own : HANDS.ahead;
    // What was made glints at the hands; a piece placed glints where it now stands, with a settling puff of its own stuff (a rising kit's course only puffs).
    const at = e.type === 'placed' ? e : undefined;
    if (at?.course) {
      const puff = tint(fx('workDust'), stuff);
      for (let i = 0; i < puff.count * 3; i++) out.one(puff, at.x + (Math.random() - 0.5) * 3, at.y + (Math.random() - 0.5) * 3, at.z, (Math.random() - 0.5) * puff.speed, (Math.random() - 0.5) * puff.speed, Math.random() * puff.speed * 0.5);
      return;
    }
    const [x, y, z] = at ? [at.x, at.y, at.z] : [who.pos.x + Math.cos(who.angle) * ahead, who.pos.y + Math.sin(who.angle) * ahead, who.z + HANDS.up];
    for (let i = 0; i < d.count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = d.speed * (0.4 + Math.random() * 0.6);
      out.one(glint, x, y, z + Math.random() * 0.2, Math.cos(a) * s, Math.sin(a) * s, d.speed * (0.3 + Math.random()), 0.7 + Math.random() * 0.6);
    }
    const settle = at ? tint(fx('workDust'), stuff) : undefined;
    if (settle && at) for (let i = 0; i < settle.count * 2; i++) out.one(settle, at.x + (Math.random() - 0.5), at.y + (Math.random() - 0.5), at.z - 0.4, (Math.random() - 0.5) * settle.speed, (Math.random() - 0.5) * settle.speed, Math.random() * settle.speed * 0.5);
  }
}
