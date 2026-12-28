// The title screen: name, which save slot, new journey or continue, host or join a friend, and the key list.
import type { Entity, Making } from '../../types';
import type { MenuAction } from './uiTypes';
import { esc } from './pieces';
import { buildMaking } from './making';

/** The key list under the menu, one line each (markup: keys in kbd tags). */
const KEYS: readonly string[] = [
  '<kbd>WASD</kbd> move · <kbd>Shift</kbd> sprint · hold <kbd>X</kbd> to crouch',
  '<kbd>Space</kbd> jump · hold in the air to glide',
  '<kbd>LMB</kbd> swing · <b>hold</b> to wind up a heavy blow (costs stamina)',
  'mouse sideways = sweep that way · still = thrust · pull down = chop. Walls, doors and trees can be struck too',
  '<kbd>RMB</kbd> guard: drag the view toward the side a blow comes from as you raise it (still = straight, for thrusts); just before a hit, the right way, parries',
  '<kbd>Q</kbd>/<kbd>MMB</kbd> cast · <kbd>B</kbd> runebook: <b>hold</b> to draw a spell, tap for the ones you cast lately',
  '<kbd>E</kbd> use / talk / open / revive / sleep in a bed · <kbd>Z</kbd> rest or wait here (again to get up)',
  '<kbd>F</kbd> grab, then throw · <kbd>G</kbd> throw what is in your hands (look down to set it at your feet)',
  '<kbd>R</kbd> sheathe or draw what is in your hands',
  '<kbd>1</kbd>–<kbd>4</kbd> quick use (draught, flask, bread…) · in the bag, click an item then a number to change a key',
  '<kbd>I</kbd>/<kbd>Tab</kbd> bag (drag items onto the world to throw, or things lying nearby into the bag)',
  '<kbd>C</kbd> you: armour on a paperdoll, stats, skills, afflictions (double-click armour in the bag to wear it, drag anything onto the hands to hold it)',
  '<kbd>K</kbd> making · <kbd>P</kbd> make the last thing again · walls, floors, kits and furniture are made as pieces: hold one, look where it goes, <kbd>LMB</kbd> place · <kbd>T</kbd> turn it',
  '<kbd>J</kbd> journal · <kbd>M</kbd> map (hold: small map in your runebook)',
  '<kbd>F5</kbd> save · <kbd>F9</kbd> load · <kbd>F3</kbd> frame rate',
  '<kbd>Esc</kbd>/<kbd>O</kbd> settings and debug cheats · <kbd>Esc</kbd> also closes windows and leaves a conversation',
];

/** The slot picked last time (kept beside the name; the game's saves read it too). */
function pickedSlot(n: number): number {
  const v = Number(localStorage.getItem('no-grave-but-the-road.slot'));
  return v >= 1 && v <= n ? Math.floor(v) : 1;
}

/** Fills the title menu panel and wires its buttons. `slots`: each save slot's line, null where empty. */
export function buildTitleMenu(menuEl: HTMLElement, slots: readonly (string | null)[], openSettings: () => void, onMenu: (a: MenuAction, name: string, code: string, making?: Making) => void, preview: (m: Making) => Entity, typed?: { name: string; code: string }): void {
  const params = new URLSearchParams(location.search);
  const code = typed?.code ?? params.get('join') ?? '';
  const picked = pickedSlot(slots.length);
  const hasSave = slots[picked - 1] != null;
  const slotRow = slots.map((s, i) => `<button data-slot="${i + 1}" class="${i + 1 === picked ? 'on' : ''}">${i + 1}: ${esc(s ?? 'empty')}</button>`).join('');
  menuEl.innerHTML = `
    <h1>No Grave but the Road</h1><div class="sub">— the second journey —</div>
    <div class="row">Name <input id="ng-name" maxlength="16" value="${esc(typed?.name ?? localStorage.getItem('no-grave-but-the-road.name') ?? 'Wanderer')}"></div>
    <div class="row">World ${slotRow}</div>
    <div class="row"><button data-a="solo">New journey</button>${hasSave ? '<button data-a="continue">Continue</button>' : ''}<button data-a="host">Host co-op</button><button data-settings>Settings</button></div>
    <div class="row">Friend's code <input id="ng-code" maxlength="8" value="${esc(code)}" placeholder="ABCD12"> <button data-a="join">Join</button></div>
    <div class="keys">${KEYS.map((k) => `<div>${k}</div>`).join('')}</div>`;
  // Enter in a field does what that row is for.
  const press = (field: string, button: string): void => menuEl.querySelector(field)?.addEventListener('keydown', (ev) => {
    if ((ev as KeyboardEvent).key === 'Enter') menuEl.querySelector<HTMLButtonElement>(button)?.click();
  });
  press('#ng-code', 'button[data-a=join]');
  press('#ng-name', 'button[data-a=solo]');
  menuEl.querySelector('button[data-settings]')?.addEventListener('click', () => openSettings());
  // A new journey in a full slot replaces that world (its last save stays as the slot's backup until the next save).
  menuEl.querySelectorAll<HTMLButtonElement>('button[data-slot]').forEach((b) => b.addEventListener('click', () => {
    try {
      localStorage.setItem('no-grave-but-the-road.slot', b.dataset.slot ?? '1');
    } catch {
      /* storage may be blocked */
    }
    const field = (id: string): string => menuEl.querySelector<HTMLInputElement>(id)?.value ?? '';
    buildTitleMenu(menuEl, slots, openSettings, onMenu, preview, { name: field('#ng-name'), code: field('#ng-code') });
  }));
  menuEl.querySelectorAll<HTMLButtonElement>('button[data-a]').forEach((b) => {
    b.addEventListener('click', () => {
      const a = b.dataset.a as MenuAction | undefined;
      if (!a) return;
      const name = (menuEl.querySelector('#ng-name') as HTMLInputElement | null)?.value.trim() || 'Wanderer';
      const c = (menuEl.querySelector('#ng-code') as HTMLInputElement | null)?.value.trim().toUpperCase() ?? '';
      try {
        localStorage.setItem('no-grave-but-the-road.name', name);
      } catch {
        /* storage may be blocked */
      }
      // Join with no code yet: point at the empty field rather than do nothing.
      if (a === 'join' && !c) {
        const field = menuEl.querySelector<HTMLInputElement>('#ng-code');
        field?.classList.remove('want');
        void field?.offsetWidth;
        field?.classList.add('want');
        field?.focus();
        return;
      }
      // A new traveller is made first; continuing goes straight on.
      if (a === 'continue') onMenu(a, name, c);
      else buildMaking(menuEl, name, preview, (m) => (m ? onMenu(a, name, c, m) : buildTitleMenu(menuEl, slots, openSettings, onMenu, preview, { name, code: c })));
    });
  });
}
