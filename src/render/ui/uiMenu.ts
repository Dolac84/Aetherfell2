// The start menu: name, new journey / continue / host / join, settings, and the key list.
import { esc } from './dom';

export type MenuAction = 'solo' | 'host' | 'join' | 'continue';

/** Builds the menu inside `panel` and wires its buttons. */
export function buildStartMenu(panel: HTMLElement, hasSave: boolean, onSettings: () => void, onAction: (a: MenuAction, name: string, code: string) => void): void {
  const params = new URLSearchParams(location.search);
  const code = params.get('join') ?? '';
  panel.innerHTML = `
      <h1>Aetherfell</h1><div class="sub">— the second journey —</div>
      <div class="row">Name <input id="af-name" maxlength="16" value="${esc(localStorage.getItem('aetherfell2.name') ?? 'Wanderer')}"></div>
      <div class="row"><button data-a="solo">New journey</button>${hasSave ? '<button data-a="continue">Continue</button>' : ''}<button data-a="host">Host co-op</button><button data-settings>Settings</button></div>
      <div class="row">Friend's code <input id="af-code" maxlength="8" value="${esc(code)}" placeholder="ABCD12"> <button data-a="join">Join</button></div>
      <div class="keys">
        <div><kbd>WASD</kbd> move · <kbd>Shift</kbd> sprint</div>
        <div><kbd>Space</kbd> jump · hold in the air to glide</div>
        <div><kbd>LMB</kbd> swing · <b>hold</b> to wind up a heavy blow (costs stamina)</div>
        <div>mouse sideways = sweep that way · still = thrust · pull down = chop. Walls, doors and trees can be struck too</div>
        <div><kbd>RMB</kbd> guard (tap just before a hit to parry)</div>
        <div><kbd>Q</kbd>/<kbd>MMB</kbd> cast · <kbd>B</kbd> runebook</div>
        <div><kbd>E</kbd> use / talk / open / revive</div>
        <div><kbd>F</kbd> grab, then throw · <kbd>G</kbd> throw what is in your hands (look down to set it at your feet)</div>
        <div><kbd>1</kbd>–<kbd>4</kbd> quick use (draught, flask, bread…) · in the bag, click an item then a number to change a key</div>
        <div><kbd>I</kbd> bag (drag items onto the world to throw, or things lying nearby into the bag)</div>
        <div><kbd>C</kbd> you: armour on a paperdoll, stats, skills, afflictions (double-click armour in the bag to wear it, drag anything onto the hands to hold it)</div>
        <div><kbd>J</kbd> journal · <kbd>M</kbd> map</div>
        <div><kbd>F5</kbd> save · <kbd>F9</kbd> load · <kbd>F3</kbd> debug</div>
        <div><kbd>Esc</kbd>/<kbd>O</kbd> settings and debug cheats</div>
      </div>`;
  panel.querySelector('button[data-settings]')?.addEventListener('click', onSettings);
  panel.querySelectorAll<HTMLButtonElement>('button[data-a]').forEach((b) => {
    b.addEventListener('click', () => {
      const a = b.dataset.a as MenuAction | undefined;
      if (!a) return;
      const name = (panel.querySelector('#af-name') as HTMLInputElement | null)?.value.trim() || 'Wanderer';
      const c = (panel.querySelector('#af-code') as HTMLInputElement | null)?.value.trim().toUpperCase() ?? '';
      try {
        localStorage.setItem('aetherfell2.name', name);
      } catch {
        /* storage may be blocked */
      }
      onAction(a, name, c);
    });
  });
}
