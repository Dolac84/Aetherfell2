// A caster changing its spell: it draws the new one rune by rune where everyone can see and hear it, then casts it, or wipes it if the foe has moved
import type { Creature, RuneId, SimContext } from '../../types';

export function startDrawing(e: Creature, runes: readonly RuneId[]): void {
  e.ai.draw = { runes: [...runes], t: 0 };
  e.actor.sheet.drawing = [];
}

export function stopDrawing(e: Creature): void {
  delete e.ai.draw;
  delete e.actor.sheet.drawing;
}

/** One step of it, a rune every `every` ticks, the foe `far` m off. */
export function drawOn(ctx: SimContext, e: Creature, every: number, far: number): void {
  const d = e.ai.draw;
  const { sheet } = e.actor;
  // Knocked out of its hand meanwhile (sim/magic took the runes): it thinks again.
  if (!d || !sheet.drawing) return stopDrawing(e);
  if (++d.t % every) return;
  const n = sheet.drawing.length;
  const rune = d.runes[n];
  const band = sheet.spells?.find((s) => s.runes.join() === d.runes.join())?.range;
  if (band && (far < band[0] * 0.75 || far > band[1] * 1.2)) {
    // No use from here: it wipes the circle and picks another at its next thought.
    stopDrawing(e);
    e.actor.castCooldown = 0;
    e.ai.think = 0;
    return;
  }
  if (rune) {
    sheet.drawing = [...sheet.drawing, rune];
    ctx.emit({ type: 'runeLinked', entity: e.id, rune, x: e.pos.x, y: e.pos.y, z: e.z + 1.3 });
    return;
  }
  sheet.prepared = [...d.runes];
  e.actor.wantCast = true;
  stopDrawing(e);
}
