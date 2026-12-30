// The journal page: quests, guilds, old scores, places and entries
import type { Entity, SimState } from '../../types';
import { esc } from './pieces';
import { CONTENT, guildRank } from '../../content';

/** The journal page; returns the key it drew. */
export function drawJournal(box: HTMLElement, state: SimState, last: string, me?: Entity): string {
  const found = state.locations.filter((l) => l.discovered);
  const guilds = Object.entries(me?.player?.guilds ?? {});
  const rivals = Object.values(me?.player?.rivals ?? {});
  const key = `j|${state.journal.length}|${found.length}|${state.quests.map((q) => q.state + q.progress).join(',')}|${guilds.join(',')}|${rivals.map((r) => `${r.name}${r.marks.length}${r.word.at(-1)?.text ?? ''}${r.over ?? ''}`).join(',')}`;
  if (key === last) return last;
  // Work in hand first, then what is done (dimmed).
  const quests = [...state.quests.filter((q) => q.state === 'active'), ...state.quests.filter((q) => q.state === 'done')];
  const qh = quests.length
    ? quests.map((q) => q.state === 'done'
      ? `<div class="q done">✓ ${esc(q.title)}</div>`
      : `<div class="q">• ${esc(q.title)} <span class="dim">${q.progress}/${q.needed} · ${esc(q.giverName)}${q.home ? ` of ${esc(q.home.name)}` : ''}${q.where ? ` · ${esc(q.where)}` : ''}</span></div>`).join('')
    : '<div class="dim">No quests yet.</div>';
  const gh = guilds.map(([id, pts]) => {
    const g = CONTENT.guilds[id];
    return g ? `<div class="q">${esc(g.ranks[guildRank(g, pts)]?.title ?? '')} of ${esc(g.name)} <span class="dim">${pts}</span></div>` : '';
  }).join('');
  // Whoever is still out there first: what passed between you, then every trace since, newest first.
  const rh = [...rivals.filter((r) => !r.over), ...rivals.filter((r) => r.over)].map((r) => `<div class="q${r.over ? ' done' : ''}">${esc(r.name)}, ${esc(r.look)}</div><div class="entry">${esc(r.marks.join(' '))}</div>`
    + (r.over ? `<div class="entry dim">${esc(r.over)}</div>` : [...r.word].reverse().map((w) => `<div class="entry dim">Day ${w.day}: ${esc(w.text)}</div>`).join(''))).join('');
  const places = found.length ? `<div class="places">${found.map((l) => esc(l.name)).sort((a, b) => a.localeCompare(b)).map((n) => `<span>${n}</span>`).join('')}</div>` : '<div class="dim">None yet.</div>';
  // Newest first, under one heading per day.
  let day = -1;
  const entries = state.journal.slice(-30).reverse().map((j) => {
    const head = j.day !== day ? `<div class="day">Day ${j.day}</div>` : '';
    day = j.day;
    return `${head}<div class="entry">${esc(j.text)}</div>`;
  }).join('') || '<div class="dim">Nothing written yet.</div>';
  box.innerHTML = `<div class="title-row grip"><h2>Journal</h2><button data-close>×</button></div><h3>Quests</h3>${qh}${gh ? `<h3>Guilds</h3>${gh}` : ''}${rh ? `<h3>Old scores</h3>${rh}` : ''}<h3>Places <span class="dim">${found.length || ''}</span></h3>${places}<h3>Entries</h3>${entries}`;
  return key;
}
