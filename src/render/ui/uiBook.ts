// The runebook panel: lay up to three known runes into the slots, read what they make, and prepare it.
import type { Entity, RuneId } from '../../types';
import { CONTENT, MAX_SPELL_RUNES, composeSpell, describeSpell, spellFor, spellKey } from '../../content';
import { esc } from './dom';

/** What the runebook reads of the window, and the one thing it asks it to do. */
export interface BookHost {
  book: HTMLElement;
  bookKey: string;
  /** Runes laid into the book's slots but not prepared yet (local to this screen). */
  draft: RuneId[];
  toggle(what: 'inventory' | 'paperdoll' | 'journal' | 'map' | 'runebook' | 'debug' | 'escape' | 'settings'): void;
  /** Runebook: make these runes the prepared spell. */
  prepare(runes: readonly RuneId[]): void;
}

export function updateBook(h: BookHost, e: Entity): void {
  const p = e.player;
  if (!p) return;
  const key = `${h.draft.join('+')}|${p.runes.join(',')}|${spellKey(p.prepared)}|${p.maxMana}`;
  if (key === h.bookKey) return;
  h.bookKey = key;
  const draft = h.draft;
  const slots = Array.from({ length: MAX_SPELL_RUNES }, (_, i) => {
    const r = draft[i];
    const d = r ? CONTENT.runes[r] : undefined;
    return d ? `<button class="slot full" data-slot="${i}" title="Remove">${esc(d.glyph)}<small>${esc(d.name)}</small></button>` : `<div class="slot"><small>empty</small></div>`;
  }).join('');
  let preview = '<div class="dim">Pick runes below. A spell needs an essence; add a shape to change how it travels and a power to bend it.</div>';
  let canPrepare = false;
  if (draft.length) {
    const made = composeSpell(CONTENT, draft);
    if (made.ok) {
      const sp = made.spell;
      canPrepare = true;
      const casts = Math.floor(p.maxMana / sp.cost);
      preview = `<div class="spellname">${esc(sp.name)}</div><div class="words">“${esc(sp.words)}”</div>
          <div>${sp.cost} aether a cast · about ${casts} cast${casts === 1 ? '' : 's'} from full</div>
          ${describeSpell(CONTENT, sp).map((l) => `<div>· ${esc(l)}</div>`).join('')}`;
    } else preview = `<div class="problem">${esc(made.problem)}</div>`;
  }
  const current = spellFor(CONTENT, spellKey(p.prepared));
  const group = (title: string, pick: (id: RuneId) => boolean): string => {
    const btns = CONTENT.runeOrder
      .filter(pick)
      .map((id) => {
        const d = CONTENT.runes[id];
        if (!d) return '';
        if (!p.runes.includes(id)) return `<div class="rune unknown" title="Not found yet. Search ruins and standing stones."><b>?</b><small>unknown</small></div>`;
        const on = draft.includes(id) ? ' on' : '';
        return `<button class="rune${on}" data-rune="${esc(id)}" title="${esc(d.text)}"><b>${esc(d.glyph)}</b><small>${esc(d.name)}</small></button>`;
      })
      .join('');
    return `<h3>${title}</h3><div class="grid">${btns}</div>`;
  };
  const known = p.runes.length;
  const total = CONTENT.runeOrder.length;
  h.book.innerHTML = `<h2>Runebook</h2>
      <div class="dim">Prepared: ${current ? esc(current.name) : 'nothing'} · ${known} of ${total} runes found</div>
      <div class="slots">${slots}</div>
      <div class="preview">${preview}</div>
      <div class="row"><button data-act="prepare"${canPrepare ? '' : ' disabled'}>Prepare spell</button><button data-act="clear">Clear</button><button data-act="close">Close <kbd>B</kbd></button></div>
      ${group('Essences — what it is made of', (id) => !!CONTENT.runes[id]?.essence)}
      ${group('Shapes — how it travels', (id) => !!CONTENT.runes[id]?.shape)}
      ${group('Powers — how it bends', (id) => !!CONTENT.runes[id]?.power)}
      <div class="hint">Hover a rune to read it. Hidden runes wait in ruins and at standing stones.</div>`;
  h.book.querySelectorAll<HTMLElement>('button[data-rune]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = b.dataset.rune;
      if (!id) return;
      if (h.draft.includes(id)) h.draft = h.draft.filter((x) => x !== id);
      else if (h.draft.length < MAX_SPELL_RUNES) h.draft = [...h.draft, id];
      updateBook(h, e);
    }),
  );
  h.book.querySelectorAll<HTMLElement>('button[data-slot]').forEach((b) =>
    b.addEventListener('click', () => {
      const i = Number(b.dataset.slot);
      h.draft = h.draft.filter((_, j) => j !== i);
      updateBook(h, e);
    }),
  );
  h.book.querySelectorAll<HTMLElement>('button[data-act]').forEach((b) =>
    b.addEventListener('click', () => {
      const act = b.dataset.act;
      if (act === 'prepare' && composeSpell(CONTENT, h.draft).ok) h.prepare(h.draft);
      else if (act === 'clear') {
        h.draft = [];
        updateBook(h, e);
      } else if (act === 'close') h.toggle('runebook');
    }),
  );
}
