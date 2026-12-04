// What the sim's events turn into on screen: log lines, toasts and speech bubbles.
import type { SimEvent, SimState } from '../../types';
import { CONTENT, itemDef, spellFor } from '../../content';
import { el, esc } from './dom';

/** Everything an event may reach: the two windows, the toast banner, the log and the speech layer. */
export interface EventHost {
  toast(title: string, sub?: string): void;
  line(text: string): void;
  sayLayer: HTMLElement;
  says: { speaker: number; text: string; until: number; el: HTMLElement }[];
  store: { toggle(entity: number): void };
  doll: { toggle(open?: boolean): void };
}

/** Turns the sim's events into what the player sees: toasts, log lines and speech bubbles. */
export function onEvent(host: EventHost, e: SimEvent, localId: number | null, state: SimState): void {
  switch (e.type) {
    case 'storeOpened':
      if (e.player !== localId) break;
      host.store.toggle(e.entity);
      if (!state.entities.get(e.entity)?.stored) host.doll.toggle(true);
      break;
    case 'discovered':
      host.toast(e.name, 'discovered');
      break;
    case 'journal':
      host.line(e.text);
      break;
    case 'notice':
      if (e.player === localId) host.line(e.text);
      break;
    case 'pickup':
      if (e.player === localId) host.line(`+${e.count} ${itemDef(CONTENT, e.item)?.name ?? e.item}`);
      break;
    case 'skillUp':
      if (e.player === localId) host.toast(`${e.skill[0]?.toUpperCase() ?? ''}${e.skill.slice(1)} ${e.level}`, 'skill improved');
      break;
    case 'doorJammed':
      host.line('Something heavy is blocking the door.');
      break;
    case 'fizzle':
      if (e.entity === localId) host.line('Not enough aether.');
      break;
    case 'runeLearned':
      if (e.player === localId) host.toast(`${CONTENT.runes[e.rune]?.glyph ?? ''} ${CONTENT.runes[e.rune]?.name ?? e.rune}`, 'rune learned · open your runebook (B)');
      break;
    case 'spellPrepared':
      if (e.entity === localId) {
        const sp = spellFor(CONTENT, e.spell);
        host.line(sp ? `Prepared ${sp.name} — "${sp.words}"` : 'Your hands are empty of magic.');
      }
      break;
    case 'playerJoined':
      host.line(`${e.name} joined.`);
      break;
    case 'say': {
      const s = state.entities.get(e.speaker);
      if (!s) break;
      const bubble = el('div', 'say', host.sayLayer, esc(e.text.length > 64 ? `${e.text.slice(0, 61)}…` : e.text));
      host.says.push({ speaker: e.speaker, text: e.text, until: performance.now() + 4000, el: bubble });
      break;
    }
    default:
      break;
  }
}
