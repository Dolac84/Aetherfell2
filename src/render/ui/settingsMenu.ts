import type { CheatValue, Entity, NetRole, SimState } from '../../types';
import { makeMovable, resetLayout } from './movable';
import { CHEAT_CSS, CheatPanel } from './cheatMenu';
import { SETTINGS, SETTING_GROUPS } from '../../settings';
import type { SettingDef, SettingGroup, SettingsStore } from '../../settings';

/** What the menu can ask for. Cheats go out as requests; the host's sim decides what happens. */
export interface SettingsMenuCallbacks {
  cheat(id: string, value: CheatValue): void;
}

type Tab = SettingGroup | 'Debug cheats';

const CSS = `
#ui .settings { left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(940px, calc(100cqw - 24px)); height: min(600px, calc(100cqh - 40px)); box-sizing: border-box; z-index: 20; display: grid; grid-template-columns: 1fr 1fr; column-gap: 72px; }
#ui.prestart > .settings:not(.hidden) { display: grid !important; }
#ui .settings .leaf { min-height: 0; display: flex; flex-direction: column; }
#ui .settings .tabs, #ui .settings .subs { flex: none; display: flex; flex-direction: column; align-items: flex-start; gap: 0; margin-bottom: 10px; }
#ui .settings .subs { margin-left: 14px; padding-left: 8px; border-left: 1px solid var(--edge); }
#ui .settings .link { cursor: pointer; padding: 1px 2px; font-size: 18px; color: var(--text-soft); }
#ui .settings .subs .link { font-size: 16px; }
#ui .settings .link:hover, #ui .settings .link.on { color: var(--gold); }
#ui .settings .link.on { text-decoration: underline; text-underline-offset: 3px; }
#ui .settings .link.cheat { color: var(--warn); margin-top: 6px; }
#ui .settings .body { flex: 1; min-height: 0; overflow: auto; padding-right: 6px; }
#ui .settings .opt { display: grid; grid-template-columns: minmax(140px, 1fr) minmax(150px, 1.2fr); gap: 2px 12px; align-items: center; padding: 7px 0; border-bottom: 1px solid var(--edge); font-size: 15px; }
#ui .settings .opt .ctl { display: flex; gap: 8px; align-items: center; justify-content: flex-end; }
#ui .settings .opt .val { min-width: 48px; text-align: right; color: var(--gold); }
#ui .settings input[type=range] { flex: 1; accent-color: var(--gold); min-width: 0; background: none; box-shadow: none; padding: 0; }
#ui .settings input[type=checkbox] { width: 18px; height: 18px; accent-color: var(--gold); }
#ui .settings .ctl button { white-space: nowrap; }
#ui .settings select { min-width: 0; padding: 2px 4px; max-width: 100%; }
#ui .settings h3 { margin: 12px 0 2px; font-size: 13px; color: var(--brass); text-transform: uppercase; letter-spacing: .08em; }
#ui .settings .note { margin: 4px 0 8px; padding: 6px 8px; border-left: 3px double var(--edge); font-size: 13px; }
#ui .settings .note.warn { border-color: var(--warn); }
#ui .settings button.go.on { color: var(--go); }
#ui .settings .foot { margin-top: auto; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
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
  /** Video changes waiting for Apply (rebuilding the view on every nudge froze the game). */
  private readonly pending = new Map<string, number | boolean | string>();

  constructor(
    host: HTMLElement,
    private readonly store: SettingsStore,
    private readonly cb: SettingsMenuCallbacks,
  ) {
    const style = document.createElement('style');
    style.textContent = CSS + CHEAT_CSS;
    document.head.appendChild(style);
    this.el = document.createElement('div');
    this.el.className = 'panel book settings hidden';
    host.appendChild(this.el);
    makeMovable(this.el, 'settings', true);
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
    const key = `${running}|${role}|${me?.id ?? -1}|${JSON.stringify(me?.player?.cheats ?? {})}|${JSON.stringify(state?.cheats ?? {})}|${state?.locations.length ?? 0}|${me?.actor?.sheet.runes.length ?? 0}|${this.store.bool('allowGuestCheats')}`;
    if (key === this.cheatKey) return;
    this.cheatKey = key;
    this.build(state, role, running, me);
  }

  private build(state: SimState | null, role: NetRole, running: boolean, me: Entity | null = null): void {
    const tabs: Tab[] = [...SETTING_GROUPS, 'Debug cheats'];
    const tabRow = tabs.map((t) => `<a data-tab="${esc(t)}" class="link${t === this.tab ? ' on' : ''}${t === 'Debug cheats' ? ' cheat' : ''}">${esc(t)}</a>`).join('');
    const cheat = this.tab === 'Debug cheats';
    const secs = cheat ? [] : sectionsOf(this.tab as SettingGroup);
    const sub = secs.includes(this.sub.get(this.tab) ?? '') ? (this.sub.get(this.tab) ?? GENERAL) : (secs[0] ?? GENERAL);
    const subs = secs.length > 1 ? `<div class="subs">${secs.map((x) => `<a data-sub="${esc(x)}" class="link${x === sub ? ' on' : ''}">${esc(x)}</a>`).join('')}</div>` : '';
    const body = cheat ? this.cheats.html(state, role, running, me, this.store.bool('allowGuestCheats')) : this.settingsHtml(this.tab as SettingGroup, sub);
    this.el.innerHTML = `<div class="leaf"><h2>Settings</h2><div class="tabs">${tabRow}</div>${subs}
      <div class="foot">${this.tab === 'Debug cheats' ? '<span></span>' : `<button data-reset>Reset ${esc(this.tab.toLowerCase())}</button>`}${this.tab === 'Video' ? '<button data-apply class="go">Apply settings</button>' : ''}${this.tab === 'Game' ? '<button data-layout>Put windows back</button>' : ''}<button data-settings-close>Close <kbd>Esc</kbd></button></div></div><div class="leaf"><div class="body">${body}</div></div>`;
    this.el.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        this.tab = (b.dataset.tab as Tab | undefined) ?? 'Sound';
        this.cheatKey = '';
        this.build(state, role, running, me);
      }),
    );
    this.el.querySelectorAll<HTMLElement>('[data-sub]').forEach((b) =>
      b.addEventListener('click', () => {
        this.sub.set(this.tab, b.dataset.sub ?? GENERAL);
        this.build(state, role, running, me);
      }),
    );
    this.el.querySelector('button[data-settings-close]')?.addEventListener('click', () => this.toggle(false));
    this.el.querySelector('button[data-reset]')?.addEventListener('click', () => {
      if (this.tab === 'Video') this.pending.clear();
      if (this.tab !== 'Debug cheats') this.store.reset(this.tab);
    });
    this.el.querySelector('button[data-layout]')?.addEventListener('click', () => resetLayout());
    this.el.querySelector('button[data-apply]')?.addEventListener('click', () => {
      const all = [...this.pending];
      this.pending.clear();
      for (const [id, v] of all) this.store.set(id, v);
      this.syncValues();
    });
    if (this.tab === 'Debug cheats') this.cheats.wire(this.el, this.cb);
    else this.wireSettings();
  }

  // Settings ----------------------------------------------------------------------------------

  private settingsHtml(group: SettingGroup, section: string): string {
    return SETTINGS.filter((d) => d.group === group && (d.section ?? GENERAL) === section)
      .map((d) => `<div class="opt" data-id="${esc(d.id)}"${d.help ? ` data-tip="${esc(`${d.label}\n${d.help}`)}"` : ''}><label for="set-${esc(d.id)}">${esc(d.label)}</label><div class="ctl">${this.control(d)}</div></div>`)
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
        const v = d.kind === 'slider' ? Number(input.value) : d.kind === 'toggle' && input instanceof HTMLInputElement ? input.checked : input.value;
        if (d.group !== 'Video') { this.store.set(d.id, v); return; }
        this.pending.set(d.id, v);
        this.syncValues();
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
      const p = this.pending.get(d.id);
      if (d.kind === 'slider') {
        const v = typeof p === 'number' ? p : this.store.num(d.id);
        input.value = String(v);
        const out = input.parentElement?.querySelector('.val');
        if (out) out.textContent = d.format ? d.format(v) : String(v);
      } else if (d.kind === 'toggle' && input instanceof HTMLInputElement) input.checked = typeof p === 'boolean' ? p : this.store.bool(d.id);
      else input.value = typeof p === 'string' ? p : this.store.str(d.id);
    }
    this.el.querySelector('button[data-apply]')?.classList.toggle('on', this.pending.size > 0);
  }
}
