// The Debug cheats tab of the settings menu: one row per cheat in content/cheats.ts, a search box, and the pickers
import type { CheatDef, CheatValue, Entity, NetRole, SimState } from '../../types';
import { CONTENT, tunedValue } from '../../content';
import { CHEATS } from '../../content/cheats';
import { esc } from './bagParts';

export const CHEAT_CSS = `
#ui .settings .find { width: 100%; box-sizing: border-box; padding: 4px 6px; margin: 2px 0 6px; }
#ui .settings input[type=text] { min-width: 0; width: 110px; padding: 2px 4px; }
#ui .settings .opt.gone, #ui .settings h3.gone { display: none; }
`;

/**
 * Builds the cheat rows from the cheat list, so a new cheat (or a new item, creature or building in
 * the content tables) shows up by itself. Cheats are only requests: `cb.cheat` sends them to the host.
 * Type in the search box to narrow the rows; Enter runs the first one left.
 */
export class CheatPanel {
  /** Last argument picked per cheat, so the menu remembers between openings. */
  private readonly picks = new Map<string, CheatValue>();
  private query = '';
  private searching = false;

  html(state: SimState | null, role: NetRole, running: boolean, me: Entity | null, guestsAllowed: boolean): string {
    if (!running || !state || !me?.player) return '<div class="note">Cheats work once you are out in the world. Start or join a journey first.</div>';
    const note =
      role === 'guest'
        ? '<div class="note warn">You are a guest. Your friend who hosts decides: cheats only work if they switch on <b>Let friends use cheats</b> (Settings, Co-op).</div>'
        : role === 'host'
          ? `<div class="note">You are hosting. Friends ${guestsAllowed ? '<b>can</b>' : 'cannot'} use cheats (Co-op tab).</div>`
          : '<div class="note">For testing and fooling around. Cheats change your saved world like anything else you do.</div>';
    // Rebuilt while you type in the search box (a cheat switched something): wire() puts you back in it.
    const active = document.activeElement;
    this.searching = active instanceof HTMLElement && active.dataset.cheatFind !== undefined;
    const flags = me.player.cheats ?? {};
    const world = state.cheats ?? {};
    let html = `${note}<input class="find" type="text" data-cheat-find placeholder="Search cheats (Enter does the first one)" value="${esc(this.query)}">`;
    let group = '';
    for (const c of CHEATS) {
      if (c.group !== group) {
        group = c.group;
        html += `<h3 data-group="${esc(group)}">${esc(group)}</h3>`;
      }
      const a = c.action;
      const toggle = a.type === 'toggle' || a.type === 'worldToggle';
      const on = a.type === 'toggle' ? !!flags[a.flag] : a.type === 'worldToggle' ? !!world[a.flag] : false;
      const btn = toggle ? `<button class="go${on ? ' on' : ''}" data-cheat="${esc(c.id)}">${on ? 'On' : 'Off'}</button>` : `<button class="go" data-cheat="${esc(c.id)}">Do it</button>`;
      const find = `${c.name} ${c.group} ${c.help}`.toLowerCase();
      html += `<div class="opt" data-find="${esc(find)}" data-in="${esc(c.group)}"><label>${esc(c.name)}</label><div class="ctl">${this.arg(c, state, me)}${btn}</div><div class="help">${esc(c.help)}</div></div>`;
    }
    return html;
  }

  /** The picker a cheat needs, from its argument kind. */
  private arg(c: CheatDef, state: SimState, me: Entity): string {
    const a = c.arg;
    const pick = this.picks.get(c.id);
    const select = (opts: { value: string; label: string }[]): string => {
      if (!opts.length) return '<span class="dim">none yet</span>';
      const chosen = typeof pick === 'string' || typeof pick === 'number' ? String(pick) : '';
      return `<select data-arg="${esc(c.id)}">${opts.map((o) => `<option value="${esc(o.value)}"${o.value === chosen ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
    };
    const byName = (x: { label: string }, y: { label: string }): number => x.label.localeCompare(y.label);
    switch (a.kind) {
      case 'none':
        return '';
      case 'item':
        return `${select(Object.entries(CONTENT.items).map(([id, d]) => ({ value: id, label: d.name })).sort(byName))}<span class="dim">×${a.count}</span>`;
      case 'rune': {
        const known = me.actor?.sheet.runes ?? [];
        return select(CONTENT.runeOrder.map((id) => ({ value: id, label: `${CONTENT.runes[id]?.glyph ?? ''} ${CONTENT.runes[id]?.name ?? id}${known.includes(id) ? ' (known)' : ''}` })));
      }
      case 'creature':
        return select(Object.entries(CONTENT.things).filter(([, d]) => !!d.brain).map(([id, d]) => ({ value: id, label: d.name })).sort(byName));
      case 'recipe': {
        const known = me.actor?.sheet.known ?? [];
        return select(Object.entries(CONTENT.recipes).map(([id, d]) => ({ value: id, label: `${d.name}${known.includes(id) ? ' (known)' : ''}` })).sort(byName));
      }
      case 'thing':
        return select(Object.entries(CONTENT.things).filter(([, d]) => !d.brain).map(([id, d]) => ({ value: id, label: `${d.name}${d.workplace ? ` (${d.workplace})` : ''}` })).sort(byName));
      case 'structure':
        return select(Object.entries(CONTENT.structures).map(([id, d]) => ({ value: id, label: d.name })).sort(byName));
      case 'place': {
        const near = (l: { pos: { x: number; y: number } }): number => Math.hypot(l.pos.x - me.pos.x, l.pos.y - me.pos.y);
        return select(
          [...state.locations]
            .sort((x, y) => near(x) - near(y))
            .map((l) => ({ value: String(l.id), label: `${l.name}${l.discovered ? '' : ' (undiscovered)'} · ${near(l) > 1000 ? `${(near(l) / 1000).toFixed(1)} km` : `${Math.round(near(l))} m`}` })),
        );
      }
      case 'text':
        return `<input type="text" data-arg="${esc(c.id)}" placeholder="${esc(a.placeholder)}" value="${esc(typeof pick === 'string' ? pick : '')}">`;
      case 'number': {
        const now = c.action.type === 'tuneHeld' ? tunedValue(CONTENT, me, c.action.tune) : undefined;
        const v = typeof pick === 'number' ? pick : now !== undefined ? Math.round(now * 100) / 100 : a.value;
        return `<input type="range" data-arg="${esc(c.id)}" min="${a.min}" max="${a.max}" step="${a.step}" value="${v}"><span class="val" data-val="${esc(c.id)}">${esc(numberLabel(v, a.unit))}</span>`;
      }
      case 'choice':
        return select(a.options.map((o) => ({ ...o })));
    }
  }

  wire(el: HTMLElement, cb: { cheat(id: string, value: CheatValue): void }): void {
    el.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-arg]').forEach((input) => {
      const id = input.dataset.arg ?? '';
      const def = CHEATS.find((c) => c.id === id);
      const read = (): void => {
        this.picks.set(id, argValue(def, input.value));
        if (def?.arg.kind === 'number') {
          const out = el.querySelector(`[data-val="${id}"]`);
          if (out) out.textContent = numberLabel(Number(input.value), def.arg.unit);
        }
      };
      input.addEventListener('input', read);
      input.addEventListener('change', read);
      if (def?.arg.kind === 'text') input.addEventListener('keydown', (ev) => (ev as KeyboardEvent).key === 'Enter' && run(id));
    });
    const run = (id: string): void => {
      const def = CHEATS.find((c) => c.id === id);
      if (!def) return;
      const input = el.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-arg="${id}"]`);
      const value = input ? argValue(def, input.value) : null;
      if (def.arg.kind !== 'none' && value === null) return;
      cb.cheat(id, value);
    };
    el.querySelectorAll<HTMLButtonElement>('button[data-cheat]').forEach((b) => b.addEventListener('click', () => run(b.dataset.cheat ?? '')));
    const find = el.querySelector<HTMLInputElement>('[data-cheat-find]');
    if (!find) return;
    const filter = (): void => {
      this.query = find.value;
      const words = find.value.toLowerCase().split(/\s+/).filter(Boolean);
      const shown = new Set<string>();
      el.querySelectorAll<HTMLElement>('.opt[data-find]').forEach((row) => {
        const hit = words.every((w) => (row.dataset.find ?? '').includes(w));
        row.classList.toggle('gone', !hit);
        if (hit) shown.add(row.dataset.in ?? '');
      });
      el.querySelectorAll<HTMLElement>('h3[data-group]').forEach((h) => h.classList.toggle('gone', !shown.has(h.dataset.group ?? '')));
    };
    find.addEventListener('input', filter);
    find.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter') return;
      const first = el.querySelector<HTMLElement>('.opt[data-find]:not(.gone) button[data-cheat]');
      if (first) run(first.dataset.cheat ?? '');
    });
    filter();
    // The tab is rebuilt when the world changes (a cheat switched on): keep typing where you were.
    if (this.searching) {
      find.focus();
      find.setSelectionRange(find.value.length, find.value.length);
    }
  }
}

/** The menu's text for a picked value, turned into what the cheat expects (numbers stay numbers). */
function argValue(def: CheatDef | undefined, raw: string): CheatValue {
  if (!def || raw === '') return null;
  if (def.arg.kind === 'number' || def.arg.kind === 'place') {
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  return raw;
}

function numberLabel(v: number, unit: string): string {
  if (unit === ':00') return `${String(Math.floor(v)).padStart(2, '0')}:${v % 1 >= 0.5 ? '30' : '00'}`;
  return `${v} ${unit}`;
}
