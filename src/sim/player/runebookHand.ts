// The runebook in the hand: runes linked in it while it is raised (seen and heard by all), and the spell it prepares
import type { Entity, SimContext } from '../../types';
import { composeSpell, hasTool } from '../../content';

/** Only a traveller carrying a runebook can draw in one; the spell already prepared stays whatever happens to the book. */
export function runebookHand(ctx: SimContext, e: Entity): void {
  const { content } = ctx;
  const p = e.player;
  const a = e.actor;
  if (!p || !a) return;
  const input = p.input;
  const book = hasTool(content, e, 'runebook');
  const drawing = input.drawing;
  if (drawing && book && p.downed <= 0) {
    const runes = drawing.filter((r) => a.sheet.runes.includes(r)).slice(0, 24);
    if (!a.sheet.drawing) ctx.emit({ type: 'bookRaised', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z + 1.2 });
    const was = a.sheet.drawing ?? [];
    let same = 0;
    while (same < was.length && same < runes.length && was[same] === runes[same]) same++;
    // Each rune linked hums and glows as it joins: anyone near hears and sees it.
    for (let i = same; i < runes.length; i++) {
      const rune = runes[i];
      if (rune) ctx.emit({ type: 'runeLinked', entity: e.id, rune, x: e.pos.x, y: e.pos.y, z: e.z + 1.3 });
    }
    a.sheet.drawing = runes;
  } else if (a.sheet.drawing) {
    ctx.emit({ type: 'bookShut', entity: e.id, runes: a.sheet.drawing.length, x: e.pos.x, y: e.pos.y, z: e.z + 1.2 });
    delete a.sheet.drawing;
  }

  if (input.prepare === null) return;
  const runes = input.prepare;
  const unknown = runes.find((r) => !a.sheet.runes.includes(r));
  const made = runes.length ? composeSpell(content, runes) : null;
  if (!book) ctx.emit({ type: 'notice', player: e.id, text: 'You carry no runebook to draw a spell in.' });
  else if (unknown !== undefined) ctx.emit({ type: 'notice', player: e.id, text: `You do not know the ${content.runes[unknown]?.name ?? unknown} rune.` });
  else if (made && !made.ok) ctx.emit({ type: 'notice', player: e.id, text: made.problem });
  else {
    a.sheet.prepared = [...runes];
    ctx.emit({ type: 'spellPrepared', entity: e.id, spell: made ? made.spell.id : '' });
  }
}
