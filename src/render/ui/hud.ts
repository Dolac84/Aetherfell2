// The always-on HUD: flasks, quick keys, prepared spell, compass band, day and party plates, the work under way. Each part can be dragged.
import type { Entity, ItemStack, NetStatus, SimState } from '../../types';
import { TICK_RATE, bagOf } from '../../types';
import { CONTENT, isNight, itemDef, overcastAt, rainAt, seasonName, spellFor, spellKey, workProgress } from '../../content';
import { iconUrl } from './bagParts';
import { makeMovable } from './movable';
import { el, esc, setHtml, setText } from './pieces';
import { Vessels } from './vessels';
import { BodyFigure } from './bodyFigure';
import { HelmPanel } from './helmPanel';

/** A distance as the compass shows it, rounded so walking does not change it every step. */
function distText(d: number): string {
  if (d >= 1000) return `${(d / 1000).toFixed(1)}km`;
  return `${d < 100 ? Math.round(d / 5) * 5 : Math.round(d / 10) * 10}m`;
}

export class Hud {
  private readonly vessels: Vessels;
  private readonly figure: BodyFigure;
  private readonly marks: HTMLElement;
  private marksKey = '';
  private readonly seen = new Map<string, number>();
  private readonly quickbar: HTMLElement;
  private quickKey = '';
  private counts: number[] = [];
  private flashed: { slot: number; ok: boolean; until: number } | null = null;
  private readonly spellbar: HTMLElement;
  private spellbarKey = '';
  private readonly compass: HTMLElement;
  private readonly info: HTMLElement;
  private readonly netEl: HTMLElement;
  private readonly work: HTMLElement;
  private workKey = '';
  private workPct = -1;
  private readonly helm: HelmPanel;

  constructor(host: HTMLElement) {
    const left = el('div', 'hud-left', host);
    left.dataset.drag = 'all';
    this.marks = el('div', 'marks', left);
    this.quickbar = el('div', 'belt', left);
    const shelf = el('div', 'shelf vessels', left);
    this.vessels = new Vessels(shelf);
    this.figure = new BodyFigure(shelf);
    this.spellbar = el('div', 'slab spellbar', host);
    this.compass = el('div', 'band compass', host);
    this.info = el('div', 'band info', host);
    this.netEl = el('div', 'band net', host);
    this.work = el('div', 'band work hidden', host);
    for (const [e, name] of [[left, 'hud.flasks'], [this.spellbar, 'hud.spell'], [this.compass, 'hud.compass'], [this.info, 'hud.day'], [this.netEl, 'hud.party'], [this.work, 'hud.work']] as const) {
      e.dataset.drag = 'all';
      makeMovable(e, name);
    }
    this.helm = new HelmPanel(host);
    new ResizeObserver(() => (this.compassWidth = this.compass.clientWidth || 400)).observe(this.compass);
  }

  update(state: SimState, e: Entity | null, quick: readonly string[], net: NetStatus): void {
    const p = e?.player ? e.actor?.sheet : undefined;
    if (e && p) {
      this.vessels.update([[Math.max(0, e.hp), e.maxHp], [p.stamina, p.maxStamina], [p.mana, p.maxMana]], e);
      this.figure.update(e);
      this.updateMarks(e);
      this.updateSpellbar(e);
      this.updateQuickbar(bagOf(e), quick);
      this.updateCompass(state, e);
    }
    this.updateWork(e);
    this.helm.update(state, e);
    const w = state.weather;
    const hours = Math.floor(w.time * 24);
    const mins = Math.floor((w.time * 24 - hours) * 60);
    const here = e ? rainAt(CONTENT.sky, w, e.pos.x, e.pos.y, e.z) : 0;
    const over = e ? overcastAt(CONTENT.sky, w, e.pos.x, e.pos.y) : 0;
    const sky = here > 0.6 ? 'storm' : here > 0.15 ? 'rain' : over > 0.5 ? 'overcast' : 'clear';
    const wind = Math.hypot(w.wind.x, w.wind.y);
    setText(this.info, `Day ${w.day}, ${seasonName(w)}  ${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}  ${sky}, wind ${wind.toFixed(0)} m/s${w.aurora > 0 && isNight(CONTENT.rules.day, w) ? '  ✦ aurora' : ''}`);
    this.netEl.classList.toggle('busy', net.message !== '');
    const role = net.role === 'host' ? 'Hosting' : net.role === 'guest' ? 'Guest' : 'Solo';
    setText(this.netEl, net.role === 'solo' ? net.message || role : `${role}${net.code ? `  ·  code ${net.code}` : ''}  ·  ${net.peers + 1} in party${net.message ? `\n${net.message}` : ''}`);
  }

  /** What is wrong (or right) with you: every status on your body by name, coloured by its first tag, with seconds left
   * unless it lasts while its cause does; a new one flashes. */
  private updateMarks(e: Entity): void {
    const now = performance.now();
    const on: string[] = [];
    for (const [id, t] of Object.entries(e.status)) {
      const d = t > 0 ? CONTENT.statuses[id] : undefined;
      if (!d) continue;
      if (!this.seen.has(id)) this.seen.set(id, now);
      const left = d.lasting ? '' : ` ${Math.ceil(t / TICK_RATE)}s`;
      on.push(`${id}|${d.tags[0] ?? ''}|${d.name}${left}|${now - (this.seen.get(id) ?? now) < 1500 ? 1 : 0}`);
    }
    for (const id of this.seen.keys()) if (!((e.status[id] ?? 0) > 0)) this.seen.delete(id);
    const key = on.join(';');
    if (key === this.marksKey) return;
    this.marksKey = key;
    setHtml(this.marks, on.map((m) => {
      const [, tag, text, fresh] = m.split('|');
      const col = CONTENT.ui.marks[tag ?? ''] ?? CONTENT.ui.marks[''] ?? '';
      return `<span class="mark${fresh === '1' ? ' fresh' : ''}" style="color:${esc(col)}">${esc(text)}</span>`;
    }).join(''));
  }

  /** The work under way, while the making window is shut too: what, how far along, and whether it waits for you to come back. */
  private updateWork(e: Entity | null): void {
    const w = e ? workProgress(CONTENT, e) : null;
    const key = w ? `${w.recipe.name}|${w.away}` : '';
    if (key !== this.workKey) {
      this.workKey = key;
      this.work.classList.toggle('hidden', !w);
      if (!w) return;
      this.work.classList.toggle('away', w.away);
      // Built once per piece of work; the bar and the number change in place, so the bar slides instead of jumping.
      this.work.innerHTML = `${esc(w.recipe.name)}<span class="fill"><i></i></span><span class="pct"></span>${w.away ? '<small>paused: go back</small>' : ''}`;
      this.workPct = -1;
    }
    if (!w) return;
    const pct = Math.min(100, Math.floor(w.share * 100));
    if (pct === this.workPct) return;
    this.workPct = pct;
    const bar = this.work.querySelector<HTMLElement>('.fill i');
    if (bar) bar.style.width = `${pct}%`;
    const num = this.work.querySelector('.pct');
    if (num) num.textContent = w.away ? '' : `${pct}%`;
  }

  /** A pouch answers its key: a gold flash when something is in it, a red shake when it is empty. */
  flash(slot: number): void {
    this.flashed = { slot, ok: (this.counts[slot] ?? 0) > 0, until: performance.now() + 450 };
  }

  /** The quick-use belt: a pouch per key with the picture of what is in it and how many you carry. */
  private updateQuickbar(inv: readonly ItemStack[], quick: readonly string[]): void {
    const have = (id: string): number =>
      id === '@throwable' ? inv.filter((s) => itemDef(CONTENT, s.id)?.thrown).reduce((n, s) => n + s.count, 0) : inv.filter((s) => s.id === id).reduce((n, s) => n + s.count, 0);
    const name = (id: string): string => (id === '@throwable' ? 'something to throw' : (itemDef(CONTENT, id)?.name ?? id));
    // What the pouch shows: the item itself, or for 'anything throwable' the first such thing carried.
    const shown = (id: string): string => (id === '@throwable' ? (inv.find((s) => itemDef(CONTENT, s.id)?.thrown)?.id ?? '') : id);
    const parts = quick.map((id, i) => ({ i, id, n: id ? have(id) : 0, pic: id ? shown(id) : '' }));
    const f = this.flashed;
    if (f && performance.now() > f.until) this.flashed = null;
    const lit = (i: number): string => (this.flashed?.slot === i ? (this.flashed.ok ? ' used' : ' nope') : '');
    const key = `${parts.map((p) => `${p.i}${p.id}${p.n}${p.pic}`).join('|')}|${this.flashed ? `${this.flashed.slot}${this.flashed.ok}${this.flashed.until}` : ''}`;
    if (key === this.quickKey) return;
    this.quickKey = key;
    this.counts = parts.map((p) => p.n);
    this.quickbar.innerHTML = parts
      .map((p) => `<div class="pocket${p.n > 0 && p.pic ? '' : ' empty'}${lit(p.i)}" data-tip="${esc(p.id ? `${name(p.id)}${p.n ? ` ×${p.n}` : ' (none left)'}` : 'Empty pouch')}\nKey ${p.i + 1}${p.id ? '' : ': click an item in the bag, then this number'}"><kbd>${p.i + 1}</kbd>${p.pic ? `<img alt="" src="${iconUrl(p.pic)}">` : ''}${p.n > 1 ? `<span class="n">${p.n}</span>` : ''}</div>`)
      .join('');
  }

  /** The prepared spell as runes cut in a slate (click it for its words and cost). */
  private updateSpellbar(e: Entity): void {
    const p = e.player ? e.actor?.sheet : undefined;
    if (!p) return;
    const sp = spellFor(CONTENT, spellKey(p.prepared));
    const low = sp ? p.mana < sp.cost : false;
    const key = `${spellKey(p.prepared)}|${low}`;
    if (key === this.spellbarKey) return;
    this.spellbarKey = key;
    const glyphs = p.prepared.map((r) => `<span class="glyph">${esc(CONTENT.runes[r]?.glyph ?? '?')}</span>`).join('');
    this.spellbar.classList.toggle('low', low);
    this.spellbar.innerHTML = sp
      ? `<div class="glyphs">${glyphs}</div><div class="name">${esc(sp.name)}</div>`
      : '<div class="glyphs dim">·</div>';
    if (sp) this.spellbar.dataset.tip = `${sp.name}\n“${sp.words}”\n${sp.cost} aether a cast, ${(sp.channel / 20).toFixed(1)} s to channel`;
    else delete this.spellbar.dataset.tip;
  }

  /** The strip's width, measured only when it changes: reading it each frame after the frame's writes forced a layout. */
  private compassWidth = 400;
  private updateCompass(state: SimState, e: Entity): void {
    const width = this.compassWidth;
    const fov = 2.2;
    const parts: string[] = ['<div class="needle"></div>'];
    const mark = (ang: number, cls: string, text: string): void => {
      let d = ang - e.angle;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > fov / 2) return;
      parts.push(`<span class="${cls}" style="left:${Math.round((0.5 + d / fov) * width)}px">${text}</span>`);
    };
    // World +x is east, +y is south (screen-style).
    mark(0, 'cardinal', 'E');
    mark(Math.PI / 2, 'cardinal', 'S');
    mark(Math.PI, 'cardinal', 'W');
    mark(-Math.PI / 2, 'cardinal', 'N');
    for (let i = 0; i < 8; i++) mark((i * Math.PI) / 4 + Math.PI / 8, 'tick', '·');
    // Friends first, then places nearest first; a place whose name would run into one already shown keeps only its diamond.
    const taken: [number, number][] = [];
    const label = (ang: number, cls: string, text: string, plain: string, bare: string): void => {
      let d = ang - e.angle;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > fov / 2) return;
      const x = (0.5 + d / fov) * width;
      const half = plain.length * 3 + 4;
      const free = !taken.some(([a, b]) => x - half < b && a < x + half);
      if (free) taken.push([x - half, x + half]);
      mark(ang, cls, free ? text : bare);
    };
    for (const id of Object.values(state.players)) {
      const o = state.entities.get(id);
      if (!o || o === e || !o.player) continue;
      const far = distText(Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y));
      label(Math.atan2(o.pos.y - e.pos.y, o.pos.x - e.pos.x), 'friend', `● ${esc(o.player.name)} ${far}`, `● ${o.player.name} ${far}`, '●');
    }
    // Work in hand: the spot it is about (in this realm), else the town that asked; and your fallen bag.
    const spot = (x: number, y: number, sym: string, name: string): void => {
      const d = Math.hypot(x - e.pos.x, y - e.pos.y);
      if (d >= 3) label(Math.atan2(y - e.pos.y, x - e.pos.x), 'quest', `${sym}${esc(name)} ${distText(d)}`, `${sym}${name} ${distText(d)}`, sym);
    };
    const fell = e.player?.fell;
    if (fell) spot(fell.x, fell.y, '▼', fell.realm === state.realm ? 'Your bag' : 'Your bag (below)');
    for (const w of e.player?.waiting ?? []) if (w.realm === state.realm) spot(w.x, w.y, '○', w.name);
    for (const q of state.quests) {
      if (q.state !== 'active') continue;
      const out = q.at && q.progress < q.needed && (q.realm ?? 'overworld') === state.realm;
      // The realms lie one over the other: a town of the other one is straight above or below its spot.
      const at = out ? q.at : q.home?.at;
      const off = q.home && q.home.realm !== state.realm ? (q.home.realm === 'overworld' ? ' (above)' : ' (below)') : '';
      if (at) spot(at.x, at.y, '◇', out ? q.title : `${q.home?.name ?? q.title}${off}`);
    }
    const places = state.locations
      .map((l) => ({ l, d: Math.hypot(l.pos.x - e.pos.x, l.pos.y - e.pos.y) }))
      .filter(({ l, d }) => l.discovered && d <= 2500 && d >= 6)
      .sort((p, q) => p.d - q.d);
    for (const { l, d } of places) label(Math.atan2(l.pos.y - e.pos.y, l.pos.x - e.pos.x), 'loc', `◆${esc(l.name)} ${distText(d)}`, `◆${l.name} ${distText(d)}`, '◆');
    // Rewriting the strip every frame re-lays out the page; most frames it reads the same.
    setHtml(this.compass, `<div class="strip">${parts.join('')}</div>`);
  }
}
