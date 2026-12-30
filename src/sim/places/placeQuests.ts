// A place's folk put jobs to travellers (content/quests.ts): what befell it first, else a standing job of their own now and then; old ones go
import type { Entity, PlaceBook, Quest, SimContext } from '../../types';
import { isYoung, ticksPerHour } from '../../content';
import { addItem } from '../../types';
import { storesOf } from '../stores';
import { bestStanding, makeQuest } from '../quests';

/**
 * Runs with the stores' upkeep for a place whose folk are about. Its quests are let go once done, lost or left untaken
 * for `quests.stale` days (the shared list stays short). Then, below `quests.open`, one more is put: its newest event no
 * older than `quests.fresh` days that a row takes up and nobody was asked about yet, put by the first free one of its
 * folk whose job the row names (one of theirs dead or missing: their kin first); else a standing job from one of its folk whose turn has come (every `quests.every`
 * days, sooner the better the party stands here), if the world shows the need. Pay is set aside from the purse.
 */
export function putQuests(ctx: SimContext, id: number, b: PlaceBook, folk: readonly Entity[]): void {
  const { state, content } = ctx;
  const Q = content.rules.places.quests;
  const perDay = ticksPerHour(content) * 24;
  const open: { id: number; at: number }[] = [];
  for (const o of b.quests ?? []) {
    const q = state.quests.find((x) => x.id === o.id);
    // An escort is only to be had while its caravan is still in town.
    const band = q?.kind === 'escort' ? state.groups?.list.find((x) => x.id === q.band) : undefined;
    const left = q?.kind === 'escort' && q.state === 'offered' && (!band || band.lost || band.stage !== 'there' || band.target !== id);
    if (q && !left && (q.state === 'active' || (q.state === 'offered' && state.tick - o.at < Q.stale * perDay))) open.push(o);
    else if (q) {
      // Nobody earned it: the silver set aside goes back in the store.
      if (q.state !== 'done') for (const s of storesOf(state, content, id).slice(0, 1)) addItem((s.stored ??= []), content.rules.currency, q.reward);
      state.quests.splice(state.quests.indexOf(q), 1);
    }
  }
  if (open.length) b.quests = open;
  else delete b.quests;
  if (open.length >= Q.open) return;
  const asking = new Set(open.map((o) => state.quests.find((x) => x.id === o.id)?.giverName));
  const free = (f: Entity | undefined): f is Entity => !!f?.npc && !f.dead && !f.errand && !asking.has(f.npc.name);
  const post = (q: Quest, giver: Entity): void => {
    state.quests.push(q);
    (b.quests ??= []).push({ id: q.id, at: state.tick });
    if (giver.npc) giver.npc.questId = q.id;
  };
  const today = state.weather.day;
  for (let i = b.log.length - 1; i >= 0; i--) {
    const ev = b.log[i];
    if (!ev || ev.asked || today - ev.day > Q.fresh) continue;
    for (const [key, def] of Object.entries(content.quests)) {
      if (!def.on?.includes(ev.what)) continue;
      const own = def.kin && ev.kin ? folk.find((f) => f.npc?.seat !== undefined && !!ev.kin?.[f.npc.seat] && !isYoung(f) && free(f)) : undefined;
      const giver = own ?? def.givers.map((r) => folk.find((f) => f.npc?.role === r && free(f))).find(free);
      const q = giver && makeQuest(ctx, id, key, giver, ev);
      const as = own?.npc?.seat === undefined ? undefined : ev.kin?.[own.npc.seat];
      if (q && as && ev.kin) q.kin = { dead: ev.dead ?? '', as, seats: Object.keys(ev.kin).map(Number) };
      if (!giver || !q) continue;
      ev.asked = true;
      post(q, giver);
      return;
    }
  }
  const gap = Q.every / (1 + Q.liked * bestStanding(ctx, id));
  for (const f of folk) {
    if (!free(f) || !f.npc) continue;
    const last = b.asked?.[f.npc.name];
    if (last !== undefined && today - last < gap) continue;
    (b.asked ??= {})[f.npc.name] = today;
    // Their job's standing rows, the likelier first (by weight), until one the world shows a need for.
    const role = f.npc.role;
    const rows = Object.entries(content.quests)
      .filter(([, d]) => !d.on && d.givers.includes(role))
      .map(([key, d]) => ({ key, k: Math.pow(ctx.rng.next(), 1 / (d.weight ?? 1)) }))
      .sort((a, z) => z.k - a.k);
    for (const { key } of rows) {
      const q = makeQuest(ctx, id, key, f);
      if (!q) continue;
      post(q, f);
      return;
    }
  }
}
