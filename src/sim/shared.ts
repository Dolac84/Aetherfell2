// The party's shared record when realms are run on different machines: news each realm's runner sends, how the save host merges it, id blocks
import type { FactionId, Home, JournalEntry, Quest, QuestState, SimState } from '../types';

/**
 * What one realm's runner changed in the shared record since its last news: lines added to the journal, how much
 * factions' feelings moved, quests made or moved on, homes claimed. Numbered by the sender (`n`), so the save host
 * merges each once and says which it has (`seen`), and the runner can lay its unanswered news over the host's record.
 */
export interface SharedNews {
  n: number;
  journal: JournalEntry[];
  /** [faction, toward, change]. */
  factions?: [FactionId, FactionId, number][];
  quests?: QuestNews[];
  homes?: Home[];
}

/** A quest made here (`made`, whole), or one moved on: progress added and/or a later state. */
export interface QuestNews {
  id: number;
  made?: Quest;
  add?: number;
  state?: QuestState;
  /** Details noted on it as it was taken on or worked at. */
  set?: Pick<Quest, 'since' | 'where' | 'counted'>;
  /** Let go: it leaves the list. */
  gone?: true;
}

const detail = (q: Quest): Pick<Quest, 'since' | 'where' | 'counted'> => ({ since: q.since, where: q.where, ...(q.counted ? { counted: [...q.counted] } : {}) });

/**
 * How a quest's progress joins up when several realms move it: kills add up ('add'); a found place counts once
 * ('max'); what is carried is counted by each realm from its own travellers when it matters ('local': never sent).
 */
export const QUEST_PROGRESS: Record<Quest['kind'], 'add' | 'max' | 'local'> = { cull: 'add', fetch: 'local', find: 'max', escort: 'max' };

const RANK: Record<QuestState, number> = { offered: 0, active: 1, done: 2, lost: 3 };

/** The shared fields, the same lists every realm's world reads (journal, quests, factions, homes). */
export interface SharedRecord {
  journal: JournalEntry[];
  quests: Quest[];
  factions: Record<FactionId, Record<FactionId, number>>;
  homes: Home[];
}

export function recordOf(state: SimState): SharedRecord {
  return {
    journal: state.journal.map((j) => ({ ...j })),
    quests: state.quests.map((q) => ({ ...q })),
    factions: copyFactions(state.factions),
    homes: (state.homes ?? []).map((h) => ({ ...h, owners: [...h.owners] })),
  };
}

function copyFactions(f: SharedRecord['factions']): SharedRecord['factions'] {
  const out: SharedRecord['factions'] = {};
  for (const [a, row] of Object.entries(f)) out[a] = { ...row };
  return out;
}

const sameHome = (a: Home, b: Home): boolean => a.realm === b.realm && a.x === b.x && a.y === b.y && a.z === b.z;

/** Lays one piece of news over a record (the save host's master copy, or a runner replaying its own unanswered news). */
export function mergeNews(state: SimState, news: SharedNews): void {
  for (const j of news.journal) state.journal.push({ ...j });
  for (const [a, b, d] of news.factions ?? []) {
    const row = (state.factions[a] ??= {});
    row[b] = Math.max(-1, Math.min(1, (row[b] ?? 0) + d));
  }
  for (const qn of news.quests ?? []) {
    let q = state.quests.find((x) => x.id === qn.id);
    if (!q && qn.made) {
      q = { ...qn.made };
      state.quests.push(q);
      continue;
    }
    if (!q) continue;
    if (qn.gone) {
      state.quests.splice(state.quests.indexOf(q), 1);
      continue;
    }
    if (qn.set) Object.assign(q, qn.set);
    if (qn.add) q.progress = Math.max(0, Math.min(q.needed, q.progress + qn.add));
    if (qn.state && RANK[qn.state] > RANK[q.state]) q.state = qn.state;
    if (q.state === 'done') q.progress = q.needed;
  }
  if (news.homes?.length) {
    const homes = (state.homes ??= []);
    for (const h of news.homes) if (!homes.some((o) => sameHome(o, h))) homes.push({ ...h, owners: [...h.owners] });
  }
}

/**
 * Takes the master record as the save host sent it: our shared fields become exactly it. Id counters stay ours: a
 * runner gives ids out of its own grant, and the host's counters already stand past every grant.
 */
export function adoptRecord(state: SimState, r: SharedRecord): void {
  const c = structuredClone(r);
  state.journal = c.journal;
  state.quests = c.quests;
  state.factions = c.factions;
  state.homes = c.homes;
}

interface QuestMark {
  detail: string;
  progress: number;
  state: QuestState;
}

/**
 * A realm runner's side: notes the shared record as it stood after the last news (or the host's record), and from it
 * finds what this realm changed since. News not yet answered is kept and laid again over each record the host sends,
 * so a feeling soured here a moment ago is never lost under the host's slightly older copy.
 */
export class SharedOutbox {
  private journal = 0;
  private factions: SharedRecord['factions'] = {};
  private quests = new Map<number, QuestMark>();
  private homes = 0;
  private n = 0;
  private waiting: SharedNews[] = [];

  constructor(state: SimState) {
    this.mark(state);
  }

  /** How many pieces of news the host has not answered yet. */
  get unanswered(): number {
    return this.waiting.length;
  }

  private mark(state: SimState): void {
    this.journal = state.journal.length;
    this.factions = copyFactions(state.factions);
    this.quests = new Map(state.quests.map((q) => [q.id, { progress: q.progress, state: q.state, detail: JSON.stringify(detail(q)) }]));
    this.homes = state.homes?.length ?? 0;
  }

  /** What this realm changed since the last call (or null when nothing did); kept until the host has it. */
  take(state: SimState): SharedNews | null {
    const news: SharedNews = { n: this.n + 1, journal: state.journal.slice(this.journal).map((j) => ({ ...j })) };
    const fac: [FactionId, FactionId, number][] = [];
    for (const [a, row] of Object.entries(state.factions)) {
      for (const [b, v] of Object.entries(row)) {
        const d = v - (this.factions[a]?.[b] ?? 0);
        if (Math.abs(d) > 1e-9) fac.push([a, b, d]);
      }
    }
    if (fac.length) news.factions = fac;
    const qs: QuestNews[] = [];
    for (const q of state.quests) {
      const was = this.quests.get(q.id);
      if (!was) {
        qs.push({ id: q.id, made: { ...q } });
        continue;
      }
      const qn: QuestNews = { id: q.id };
      const how = QUEST_PROGRESS[q.kind];
      if (how === 'add' && q.progress !== was.progress) qn.add = q.progress - was.progress;
      if (how === 'max' && q.progress > was.progress) qn.add = q.progress - was.progress;
      if (q.state !== was.state) qn.state = q.state;
      if (JSON.stringify(detail(q)) !== was.detail) qn.set = detail(q);
      if (qn.add !== undefined || qn.state || qn.set) qs.push(qn);
    }
    for (const id of this.quests.keys()) if (!state.quests.some((q) => q.id === id)) qs.push({ id, gone: true });
    if (qs.length) news.quests = qs;
    const homes = state.homes ?? [];
    if (homes.length > this.homes) news.homes = homes.slice(this.homes).map((h) => ({ ...h, owners: [...h.owners] }));
    this.mark(state);
    if (!news.journal.length && !news.factions && !news.quests && !news.homes) return null;
    this.n = news.n;
    this.waiting.push(news);
    return news;
  }

  /**
   * The host's master record arrived, with the newest of our news it has merged (`seen`). Ours becomes the host's,
   * with our news it has not had laid on top again. Anything changed here since the last `take` becomes news first,
   * returned to be sent (null when there was none).
   */
  rebase(state: SimState, record: SharedRecord, seen: number): SharedNews | null {
    const fresh = this.take(state);
    this.waiting = this.waiting.filter((w) => w.n > seen);
    adoptRecord(state, record);
    for (const w of this.waiting) mergeNews(state, w);
    this.mark(state);
    return fresh;
  }

  /** The number of our oldest news the host has not answered (the next we make, when it answered all). */
  next(): number {
    return this.waiting[0]?.n ?? this.n + 1;
  }

  /** All our news the host has not answered, oldest first (sent again after a lost link). */
  pending(): readonly SharedNews[] {
    return this.waiting;
  }
}

/** Thing and quest ids a realm runner may give out: its own blocks, so two realms never make the same id. */
export interface IdGrant {
  things: [number, number];
  quests: [number, number];
}

/** Ids in a block of things and of quests (a busy city makes a few thousand things; a block lasts a long session). */
export const ID_BLOCK = 1 << 20;
export const QUEST_BLOCK = 1 << 12;

/** The save host hands out the next blocks from its own counters (its own new things then start past them). */
export function grantIds(state: SimState): IdGrant {
  const t = state.nextEntityId;
  const q = state.nextQuestId;
  state.nextEntityId += ID_BLOCK;
  state.nextQuestId += QUEST_BLOCK;
  return { things: [t, t + ID_BLOCK], quests: [q, q + QUEST_BLOCK] };
}

/** A runner starts giving out ids from its grant. */
export function useGrant(state: SimState, g: IdGrant): void {
  state.nextEntityId = g.things[0];
  state.nextQuestId = g.quests[0];
}

/** Share of a grant still unused (0..1): a runner asks for the next one well before it runs out. */
export function grantLeft(state: SimState, g: IdGrant): number {
  const t = (g.things[1] - state.nextEntityId) / (g.things[1] - g.things[0]);
  const q = (g.quests[1] - state.nextQuestId) / (g.quests[1] - g.quests[0]);
  return Math.max(0, Math.min(t, q));
}

/**
 * The save host's side: merges each runner's news once and in order (a runner sends what is still unanswered again
 * after a lost link, so repeats and gaps are expected). `seen(by)` goes back to that runner with the record.
 */
export class SharedDesk {
  private last = new Map<string, number>();

  /** Merges the news from `by` that follows on from what was merged before; true when any was new. */
  hear(state: SimState, by: string, news: readonly SharedNews[]): boolean {
    let had = this.last.get(by) ?? 0;
    let merged = false;
    for (const w of [...news].sort((a, b) => a.n - b.n)) {
      if (w.n !== had + 1) continue;
      mergeNews(state, w);
      had = w.n;
      merged = true;
    }
    this.last.set(by, had);
    return merged;
  }

  seen(by: string): number {
    return this.last.get(by) ?? 0;
  }

  /** A runner we take back after we came back ourselves: its news goes on from `next` (what came before is lost with us). */
  resume(by: string, next: number): void {
    this.last.set(by, Math.max(0, next - 1));
  }

  /** A runner that starts afresh (a new turn in a realm) numbers its news from 1 again. */
  forget(by: string): void {
    this.last.delete(by);
  }
}
