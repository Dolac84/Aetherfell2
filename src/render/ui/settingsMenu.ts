import type { CheatValue, Entity, NetRole, SimState } from '../../types';
import { CHEAT_CSS, CheatPanel } from './cheatMenu';
import { SETTINGS, SETTING_GROUPS } from '../../settings';
import type { SettingDef, SettingGroup, SettingsStore } from '../../settings';

/** What the menu can ask for. Cheats go out as requests; the host's sim decides what happens. */
export interface SettingsMenuCallbacks {
  cheat(id: string, value: CheatValue): void;
}

type Tab = SettingGroup | 'Debug cheats';

const CSS = `
#ui .settings { left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(680px, calc(100vw - 32px)); height: min(560px, calc(100vh - 64px)); box-sizing: border-box; z-index: 20; background: var(--ink); display: flex; flex-direction: column; overflow: hidden; }
#ui.prestart > .settings:not(.hidden) { display: flex !important; }
#ui .settings h2 { flex: none; }
#ui .settings .tabs { flex: none; display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px; border-bottom: 1px solid var(--edge); padding-bottom: 8px; }
#ui .settings .main { flex: 1; min-height: 0; display: flex; gap: 10px; }
#ui .settings .subs { flex: none; width: 128px; display: flex; flex-direction: column; gap: 2px; overflow: auto; border-right: 1px solid var(--edge); padding-right: 8px; }
#ui .settings .subs button { text-align: left; margin: 0; }
#ui .settings .subs button.on { background: var(--brass); color: var(--ink); }
#ui .settings .subs button.on::before { content: '▸ '; }
#ui .settings .body { flex: 1; min-width: 0; overflow: auto; padding-right: 4px; }
#ui .settings .opt label .q { color: var(--dim); font-size: 11px; margin-left: 4px; }
@media (max-width: 540px) { #ui .settings .main { flex-direction: column; } #ui .settings .subs { width: auto; flex-direction: row; flex-wrap: wrap; border-right: 0; border-bottom: 1px solid var(--edge); padding: 0 0 6px; } }
#ui .settings .tabs button.on { background: var(--brass); color: var(--ink); }
#ui .settings .tabs button.cheat { border-color: var(--danger); }
#ui .settings .opt { display: grid; grid-template-columns: minmax(150px, 1fr) minmax(140px, 1.3fr); gap: 2px 12px; align-items: center; padding: 6px 0; border-bottom: 1px solid #ffffff10; }
#ui .settings .opt .help { grid-column: 1 / -1; font-size: 11px; color: var(--dim); }
#ui .settings .opt .ctl { display: flex; gap: 8px; align-items: center; justify-content: flex-end; }
#ui .settings .opt .val { min-width: 54px; text-align: right; color: var(--gold); }
#ui .settings input[type=range] { flex: 1; accent-color: var(--brass); min-width: 0; }
#ui .settings input[type=checkbox] { width: 18px; height: 18px; accent-color: var(--brass); }
#ui .settings .ctl button { white-space: nowrap; }
#ui .settings select { min-width: 0; font: inherit; background: var(--ink); color: var(--text); border: 1px solid var(--brass); padding: 2px 4px; max-width: 100%; }
#ui .settings h3 { margin: 12px 0 2px; font-size: 12px; color: var(--brass); text-transform: uppercase; letter-spacing: .08em; }
#ui .settings .note { margin: 4px 0 8px; padding: 6px 8px; background: var(--ink); border: 1px solid var(--edge); font-size: 12px; }
#ui .settings .note.warn { border-color: var(--danger); }
#ui .settings button.go.on { background: var(--go); color: var(--ink); }
#ui .settings .foot { flex: none; display: flex; justify-content: space-between; margin-top: 8px; border-top: 1px solid var(--edge); padding-top: 6px; }
`;

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
}

const GENERAL = 'General';

/** The sub-menus of a tab, in the order their settings are listed. */
function sectionsOf(group: SettingGroup): string[] {
  return [...new Set(SETTINGS.filter((d) => d.group === group).map((d) => d.section ?? GENERAL))];
}

/**
 * The settings menu, built from the settings list (src/settings) and the cheat list
 * (content/cheats.ts): one row per entry, so new settings and cheats show up by themselves.
 * Tabs stay at the top; a tab with several sections gets a sub-menu down the left side; only the
 * list scrolls. A setting's help sentence is its hover tip.
 * Settings change locally and are remembered; cheats are only ever requests (callbacks.cheat).
 */
export class SettingsMenu {
  readonly el: HTMLElement;
  open = false;
  private tab: Tab = 'Sound';
  private readonly sub = new Map<Tab, string>();
  private cheatKey = '';
  private readonly cheats = new CheatPanel();

  constructor(
    host: HTMLElement,
    private readonly store: SettingsStore,
    private readonly cb: SettingsMenuCallbacks,
  ) {
    const style = document.createElement('style');
    style.textContent = CSS + CHEAT_CSS;
    document.head.appendChild(style);
    this.el = document.createElement('div');
    this.el.className = 'panel settings hidden';
    host.appendChild(this.el);
    // A reset or a change made elsewhere (F3) shows up in the open menu.
    this.store.onChange(() => {
      if (this.open && this.tab !== 'Debug cheats') this.syncValues();
    });
  }

  toggle(open = !this.open): void {
    this.open = open;
    this.el.classList.toggle('hidden', !open);
    this.cheatKey = '';
    if (open) this.build(null, 'solo', false);
  }

  /** Called every frame while the game runs: keeps the cheat rows in step with the world. */
  update(state: SimState | null, me: Entity | null, role: NetRole, running: boolean): void {
    if (!this.open || this.tab !== 'Debug cheats') return;
    const key = `${running}|${role}|${me?.id ?? -1}|${JSON.stringify(me?.player?.cheats ?? {})}|${JSON.stringify(state?.cheats ?? {})}|${state?.locations.length ?? 0}|${me?.player?.runes.length ?? 0}|${this.store.bool('allowGuestCheats')}`;
    if (key === this.cheatKey) return;
    this.cheatKey = key;
    this.build(state, role, running, me);
  }

  private build(state: SimState | null, role: NetRole, running: boolean, me: Entity | null = null): void {
    const tabs: Tab[] = [...SETTING_GROUPS, 'Debug cheats'];
    const tabRow = tabs.map((t) => `<button data-tab="${esc(t)}" class="${t === this.tab ? 'on' : ''}${t === 'Debug cheats' ? ' cheat' : ''}">${esc(t)}</button>`).join('');
    const cheat = this.tab === 'Debug cheats';
    const secs = cheat ? [] : sectionsOf(this.tab as SettingGroup);
    const sub = secs.includes(this.sub.get(this.tab) ?? '') ? (this.sub.get(this.tab) ?? GENERAL) : (secs[0] ?? GENERAL);
    const subs = secs.length > 1 ? `<div class="subs">${secs.map((x) => `<button data-sub="${esc(x)}" class="${x === sub ? 'on' : ''}">${esc(x)}</button>`).join('')}</div>` : '';
    const body = cheat ? this.cheats.html(state, role, running, me, this.store.bool('allowGuestCheats')) : this.settingsHtml(this.tab as SettingGroup, sub);
    this.el.innerHTML = `<h2>Settings</h2><div class="tabs">${tabRow}</div><div class="main">${subs}<div class="body">${body}</div></div>
      <div class="foot">${this.tab === 'Debug cheats' ? '<span></span>' : `<button data-reset>Reset ${esc(this.tab.toLowerCase())}</button>`}<button data-settings-close>Close <kbd>Esc</kbd></button></div>`;
    this.el.querySelectorAll<HTMLButtonElement>('button[data-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        this.tab = (b.dataset.tab as Tab | undefined) ?? 'Sound';
        this.cheatKey = '';
        this.build(state, role, running, me);
      }),
    );
    this.el.querySelectorAll<HTMLButtonElement>('button[data-sub]').forEach((b) =>
      b.addEventListener('click', () => {
        this.sub.set(this.tab, b.dataset.sub ?? GENERAL);
        this.build(state, role, running, me);
      }),
    );
    this.el.querySelector('button[data-settings-close]')?.addEventListener('click', () => this.toggle(false));
    this.el.querySelector('button[data-reset]')?.addEventListener('click', () => {
      if (this.tab !== 'Debug cheats') this.store.reset(this.tab);
    });
    if (this.tab === 'Debug cheats') this.cheats.wire(this.el, this.cb);
    else this.wireSettings();
  }

  // Settings ----------------------------------------------------------------------------------

  private settingsHtml(group: SettingGroup, section: string): string {
    return SETTINGS.filter((d) => d.group === group && (d.section ?? GENERAL) === section)
      .map((d) => `<div class="opt" data-id="${esc(d.id)}"${d.help ? ` data-tip="${esc(`${d.label}\n${d.help}`)}"` : ''}><label for="set-${esc(d.id)}">${esc(d.label)}${d.help ? '<span class="q">(?)</span>' : ''}</label><div class="ctl">${this.control(d)}</div></div>`)
      .join('');
  }

  private control(d: SettingDef): string {
    const id = `set-${esc(d.id)}`;
    if (d.kind === 'slider') return `<input id="${id}" type="range" min="${d.min}" max="${d.max}" step="${d.step}"><span class="val"></span>`;
    if (d.kind === 'toggle') return `<input id="${id}" type="checkbox">`;
    return `<select id="${id}">${d.options.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}</select>`;
  }

  private wireSettings(): void {
    for (const d of SETTINGS) {
      const input = this.el.querySelector<HTMLInputElement | HTMLSelectElement>(`#set-${d.id}`);
      if (!input) continue;
      const send = (): void => {
        if (d.kind === 'slider') this.store.set(d.id, Number(input.value));
        else if (d.kind === 'toggle' && input instanceof HTMLInputElement) this.store.set(d.id, input.checked);
        else this.store.set(d.id, input.value);
      };
      input.addEventListener(d.kind === 'slider' ? 'input' : 'change', send);
    }
    this.syncValues();
  }

  /** Shows the stored values in the controls (after opening, a reset, or a change elsewhere). */
  private syncValues(): void {
    for (const d of SETTINGS) {
      const input = this.el.querySelector<HTMLInputElement | HTMLSelectElement>(`#set-${d.id}`);
      if (!input) continue;
      if (d.kind === 'slider') {
        const v = this.store.num(d.id);
        input.value = String(v);
        const out = input.parentElement?.querySelector('.val');
        if (out) out.textContent = d.format ? d.format(v) : String(v);
      } else if (d.kind === 'toggle' && input instanceof HTMLInputElement) input.checked = this.store.bool(d.id);
      else input.value = this.store.str(d.id);
    }
  }
}
