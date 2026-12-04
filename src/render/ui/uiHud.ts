// The heads-up parts of the interface: spellbar, quick keys, compass, dialogue, journal panel, map painter and speech bubbles.
import { bagOf, type BiomeId, type Entity, type ItemStack, type NetStatus, type SimState, type WorldSampler } from '../../types';
import { CONTENT, isNight, itemDef, overcastAt, rainAt, spellFor, spellKey, thingDef } from '../../content';
import { toScreen, type Projection } from '../raycaster/camera';
import { esc } from './dom';

/** What the status line and the details corner read of a frame. */
export interface StatusFrame {
  state: SimState;
  local: Entity | null;
  net: NetStatus;
  fps: number;
  debug: string;
}

/** Map colour of a biome, from its definition (map colour, else its far colour). */
function biomeMapColour(id: BiomeId): readonly [number, number, number] {
  const b = CONTENT.biomes[id];
  return b?.map ?? b?.far ?? [92, 132, 62];
}

/** Everything the HUD parts read of the window, plus the two things they may ask it to do. */
export interface HudHost {
  spellbar: HTMLElement;
  spellbarKey: string;
  quickbar: HTMLElement;
  quickKey: string;
  compass: HTMLElement;
  dialogue: HTMLElement;
  dialogueKey: string;
  side: HTMLElement;
  sideMode: 'journal' | null;
  sideKey: string;
  mapCanvas: HTMLCanvasElement;
  mapJob: { cx: number; cy: number; row: number; img: ImageData } | null;
  says: { speaker: number; text: string; until: number; el: HTMLElement }[];
  sampler: () => WorldSampler | null;
  /** Opens or closes a panel by its key (the spellbar's own buttons use it). */
  toggle(what: 'inventory' | 'paperdoll' | 'journal' | 'map' | 'runebook' | 'debug' | 'escape' | 'settings'): void;
  /** A dialogue choice was clicked. */
  choose(i: number): void;
}

/** Quick-use keys and how many of each you carry. */
export function updateQuickbar(h: HudHost, inv: readonly ItemStack[], quick: readonly string[]): void {
  const have = (id: string): number =>
    id === '@throwable' ? inv.filter((s) => itemDef(CONTENT, s.id)?.thrown).reduce((n, s) => n + s.count, 0) : inv.filter((s) => s.id === id).reduce((n, s) => n + s.count, 0);
  const name = (id: string): string => (id === '@throwable' ? 'flask' : (itemDef(CONTENT, id)?.name ?? id));
  const parts = quick.map((id, i) => (id ? { i, id, n: have(id) } : null)).filter((x): x is { i: number; id: string; n: number } => !!x);
  const key = parts.map((p) => `${p.i}${p.id}${p.n}`).join('|');
  if (key === h.quickKey) return;
  h.quickKey = key;
  h.quickbar.innerHTML = parts.map((p) => `<span class="${p.n > 0 ? '' : 'dim'}"><kbd>${p.i + 1}</kbd> ${esc(name(p.id))}${p.n > 1 ? ` ×${p.n}` : ''}</span>`).join(' ');
}

/** Bottom-right: the prepared spell, its cost, and the runebook button. */
export function updateSpellbar(h: HudHost, e: Entity): void {
  const p = e.player;
  if (!p) return;
  const sp = spellFor(CONTENT, spellKey(p.prepared));
  const low = sp ? p.mana < sp.cost : false;
  const key = `${spellKey(p.prepared)}|${low}`;
  if (key === h.spellbarKey) return;
  h.spellbarKey = key;
  const glyphs = p.prepared.map((r) => `<span class="glyph">${esc(CONTENT.runes[r]?.glyph ?? '?')}</span>`).join('');
  h.spellbar.classList.toggle('low', low);
  h.spellbar.innerHTML = sp
    ? `<div class="glyphs">${glyphs}</div><div class="name">${esc(sp.name)}</div><div class="cost">${sp.cost} aether</div><button data-book>Runebook <kbd>B</kbd></button><button data-bag>Bag <kbd>I</kbd></button>`
    : `<div class="name dim">No spell prepared</div><button data-book>Runebook <kbd>B</kbd></button><button data-bag>Bag <kbd>I</kbd></button>`;
  h.spellbar.querySelector('button[data-book]')?.addEventListener('click', () => h.toggle('runebook'));
  h.spellbar.querySelector('button[data-bag]')?.addEventListener('click', () => h.toggle('inventory'));
}

/** The compass strip: cardinal points, discovered places near, and the rest of the party. */
export function updateCompass(h: HudHost, state: SimState, e: Entity): void {
  const width = h.compass.clientWidth || 400;
  const fov = 2.2;
  const parts: string[] = ['<div class="needle"></div>'];
  const mark = (ang: number, cls: string, text: string): void => {
    let d = ang - e.angle;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) > fov / 2) return;
    parts.push(`<span class="${cls}" style="left:${(0.5 + d / fov) * width}px">${text}</span>`);
  };
  // World +x is east, +y is south (screen-style).
  mark(0, 'cardinal', 'E');
  mark(Math.PI / 2, 'cardinal', 'S');
  mark(Math.PI, 'cardinal', 'W');
  mark(-Math.PI / 2, 'cardinal', 'N');
  for (const l of state.locations) {
    const d = Math.hypot(l.pos.x - e.pos.x, l.pos.y - e.pos.y);
    if (!l.discovered || d > 2500 || d < 6) continue;
    mark(Math.atan2(l.pos.y - e.pos.y, l.pos.x - e.pos.x), 'loc', `◆${esc(l.name)} ${d > 1000 ? `${(d / 1000).toFixed(1)}km` : `${Math.round(d)}m`}`);
  }
  for (const id of Object.values(state.players)) {
    const o = state.entities.get(id);
    if (!o || o === e || !o.player) continue;
    mark(Math.atan2(o.pos.y - e.pos.y, o.pos.x - e.pos.x), 'friend', `● ${esc(o.player.name)}`);
  }
  h.compass.innerHTML = parts.join('');
}

/** The conversation, as buttons (1..n). */
export function updateDialogue(h: HudHost, e: Entity): void {
  const d = e.player?.dialogue ?? null;
  const key = d ? `${d.speaker}|${d.text}|${d.options.map((o) => o.label).join('|')}` : '';
  if (key === h.dialogueKey) return;
  h.dialogueKey = key;
  h.dialogue.classList.toggle('hidden', !d);
  if (!d) return;
  h.dialogue.innerHTML = `<h2>${esc(d.speakerName)}</h2><div>${esc(d.text)}</div><div class="opts">${d.options.map((o, i) => `<button data-i="${i}">${i + 1}. ${esc(o.label)}</button>`).join('')}</div>`;
  h.dialogue.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => h.choose(Number(b.dataset.i))));
}

/** The side panel: the journal — quests, places found and the last entries. */
export function updateSide(h: HudHost, state: SimState, e: Entity): void {
  const p = e.player;
  if (!p || !h.sideMode) return;
  {
    const key = `j|${state.journal.length}|${state.quests.map((q) => q.state + q.progress).join(',')}`;
    if (key === h.sideKey) return;
    h.sideKey = key;
    const quests = state.quests.filter((q) => q.state !== 'offered');
    const qh = quests.length
      ? quests.map((q) => `<div>${q.state === 'done' ? '✓' : '•'} ${esc(q.title)} ${q.state === 'active' ? `(${q.progress}/${q.needed}, see ${esc(q.giverName)})` : ''}</div>`).join('')
      : '<div style="color:var(--dim)">No quests yet. Talk to village elders.</div>';
    const places = state.locations.filter((l) => l.discovered).map((l) => esc(l.name)).join(', ') || 'none yet';
    const entries = state.journal.slice(-30).reverse().map((j) => `<div style="margin:4px 0"><span style="color:var(--dim)">Day ${j.day}</span> ${esc(j.text)}</div>`).join('');
    h.side.innerHTML = `<h2>Journal</h2><h3>Quests</h3>${qh}<h3>Places</h3><div>${places}</div><h3>Entries</h3>${entries}`;
  }
}

/** Paints the overview map a few rows per frame from the world sampler. */
export function updateMap(h: HudHost, state: SimState, e: Entity): void {
  const sampler = h.sampler();
  const ctx = h.mapCanvas.getContext('2d');
  if (!sampler || !ctx) return;
  const N = h.mapCanvas.width;
  const scale = 12;
  if (!h.mapJob || Math.hypot(h.mapJob.cx - e.pos.x, h.mapJob.cy - e.pos.y) > 400) {
    h.mapJob = { cx: Math.round(e.pos.x), cy: Math.round(e.pos.y), row: 0, img: ctx.createImageData(N, N) };
  }
  const job = h.mapJob;
  const end = Math.min(N, job.row + 12);
  for (let y = job.row; y < end; y++) {
    for (let x = 0; x < N; x++) {
      const wx = job.cx + (x - N / 2) * scale;
      const wy = job.cy + (y - N / 2) * scale;
      const s = sampler.sample(wx, wy, 64);
      const c = biomeMapColour(s.biome);
      const shade = s.ground < 0 ? 1 : 0.75 + Math.min(1, s.ground / 200) * 0.45;
      const forest = s.trees > 0.08 ? 0.75 : 1;
      const o = (y * N + x) * 4;
      const rd = s.road > 0.2;
      job.img.data[o] = rd ? 150 : c[0] * shade * forest;
      job.img.data[o + 1] = rd ? 126 : c[1] * shade * forest;
      job.img.data[o + 2] = rd ? 90 : c[2] * shade * forest;
      job.img.data[o + 3] = 255;
    }
  }
  job.row = end;
  ctx.putImageData(job.img, 0, 0);
  const toMap = (x: number, y: number): [number, number] => [N / 2 + (x - job.cx) / scale, N / 2 + (y - job.cy) / scale];
  ctx.font = '8px monospace';
  for (const l of state.locations) {
    const [mx, my] = toMap(l.pos.x, l.pos.y);
    ctx.fillStyle = l.discovered ? CONTENT.hud.mapFound : CONTENT.hud.mapUnknown;
    ctx.fillRect(mx - 2, my - 2, 4, 4);
    if (l.discovered) ctx.fillText(l.name, mx + 4, my + 3);
  }
  for (const id of Object.values(state.players)) {
    const o = state.entities.get(id);
    if (!o) continue;
    const [mx, my] = toMap(o.pos.x, o.pos.y);
    ctx.fillStyle = o === e ? CONTENT.hud.mapFoe : CONTENT.hud.mapFriend;
    ctx.beginPath();
    ctx.arc(mx, my, 3, 0, Math.PI * 2);
    ctx.fill();
    if (o === e) {
      ctx.strokeStyle = CONTENT.hud.mapFoe;
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(mx + Math.cos(e.angle) * 9, my + Math.sin(e.angle) * 9);
      ctx.stroke();
    }
  }
}

/**
 * Speech bubbles follow their speaker: placed over the head on screen, hidden when off view,
 * dropped when they expire or the speaker is gone. Returns the list of bubbles still alive.
 */
export function updateSays(h: HudHost, state: SimState, proj: Projection | null, now: number): void {
  h.says = h.says.filter((s) => {
    const sp = state.entities.get(s.speaker);
    const pos = { sx: 0, sy: 0, depth: 0 };
    if (now > s.until || !sp || !proj || !toScreen(proj, sp.pos.x, sp.pos.y, sp.z + thingDef(CONTENT, sp.def).body.height + 0.3, pos) || pos.depth > 30) {
      if (now > s.until || !sp) {
        s.el.remove();
        return false;
      }
      s.el.style.display = 'none';
      return true;
    }
    const canvas = document.getElementById('screen');
    const rect = canvas?.getBoundingClientRect();
    if (!rect) return true;
    s.el.style.display = '';
    s.el.style.left = `${rect.left + (pos.sx / proj.W) * rect.width}px`;
    s.el.style.top = `${rect.top + (pos.sy / proj.H) * rect.height}px`;
    return true;
  });
}

/** The windows an in-world frame refreshes: the bag, the store, the paperdoll and the map. */
export interface PanelHost {
  bag: { update(e: Entity, proj: Projection | null, state: SimState): void };
  store: { update(state: SimState, e: Entity): void; mate(state: SimState): Entity | null | undefined };
  doll: { update(e: Entity): void };
}

/** Keeps every open panel in step with the frame: the bag, the store, the paperdoll, the prompt and the map. */
export function refreshPanels(h: HudHost, panels: PanelHost, state: SimState, e: Entity, proj: Projection | null, quick: readonly string[], mapOpen: boolean): void {
  updateSpellbar(h, e);
  updateQuickbar(h, bagOf(e), quick);
  updateCompass(h, state, e);
  updateDialogue(h, e);
  updateSide(h, state, e);
  panels.bag.update(e, proj, state);
  panels.store.update(state, e);
  panels.doll.update(panels.store.mate(state) ?? e);
  if (mapOpen) updateMap(h, state, e);
}

/** The clock, weather and party line, and the F3 details corner. */
export function updateStatusLine(info: HTMLElement, netEl: HTMLElement, debugEl: HTMLElement, f: StatusFrame, debugOn: boolean): void {
  const w = f.state.weather;
  const hours = Math.floor(w.time * 24);
  const mins = Math.floor((w.time * 24 - hours) * 60);
  const here = f.local ? rainAt(CONTENT.sky, w, f.local.pos.x, f.local.pos.y) : w.rain;
  const over = f.local ? overcastAt(CONTENT.sky, w, f.local.pos.x, f.local.pos.y) : w.cloud;
  const sky = here > 0.6 ? 'storm' : here > 0.15 ? 'rain' : over > 0.5 ? 'overcast' : w.rain > 0.3 ? 'storms about' : 'clear';
  const wind = Math.hypot(w.wind.x, w.wind.y);
  info.textContent = `Day ${w.day}  ${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}  ${sky}, wind ${wind.toFixed(0)} m/s${w.aurora > 0 && isNight(CONTENT.rules.day, w.time) ? '  ✦ aurora' : ''}`;
  const n = f.net;
  netEl.classList.toggle('busy', n.message !== '');
  netEl.textContent = n.role === 'solo' ? n.message || 'solo' : `${n.role}${n.code ? `  code ${n.code}` : ''}  ·  ${n.peers + 1} in party${n.message ? `\n${n.message}` : ''}`;
  if (debugOn) debugEl.textContent = `${f.fps.toFixed(0)} fps\n${f.debug}`;
}

// Event-to-screen (log lines, toasts, speech bubbles) lives in uiEvents.ts; re-exported for existing callers.
