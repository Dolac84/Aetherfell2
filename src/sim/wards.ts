// The district of a city a traveller walks: what its sign says, whether they may be there and why, and who within it will not have them taken
import type { Content, DistrictWays, Entity, Location, SimContext, WardPass } from '../types';
import { standingOf } from '../types';
import { fillText, isFollower, isNight, looksOf } from '../content';
import { bookHere } from './homes';
import { guildOfRole, rankOf } from './guilds';

/** How often (ticks) each traveller's district is looked at, and how far (m) past its edge it still counts as the last one (walking along one is not in and out). */
const EVERY = 20;
const EDGE = 5;

interface Laid {
  districtAt?: (x: number, y: number) => { name: string } | undefined;
}

export const wardWays = (c: Content, p: Entity): DistrictWays | undefined => c.districts[p.player?.ward?.name ?? ''];

/** Nobody is taken by the watch where they stand (`DistrictWays.sanctuary`), unless they shed blood there. */
export const sheltered = (c: Content, p: Entity): boolean => !!wardWays(c, p)?.sanctuary && !p.player?.ward?.broke;

/** What lets them onto private ground just now (`WardPass`, or a guard's leave), if anything does. */
export function passOf(ctx: SimContext, p: Entity, loc: Location, ward: DistrictWays): WardPass | 'leave' | undefined {
  const { state, content } = ctx;
  const G = content.rules.law.grounds;
  const pl = p.player;
  if (!pl || !ward.keep) return undefined;
  if (pl.leave?.place === loc.id && pl.leave.ward === ward.name && pl.leave.day === state.weather.day) return 'leave';
  const well = standingOf(bookHere(state, content, loc), pl.name);
  const holds: Record<WardPass, () => boolean> = {
    fine: () => {
      const shows = looksOf(content, p);
      return shows.includes('fine') && !shows.some((k) => content.seen.rows[k]?.bad);
    },
    known: () => well >= G.known,
    trusted: () => well >= G.trusted,
    ranked: () => content.rules.law.watch.some((r) => {
      const g = guildOfRole(ctx, r);
      return !!g && rankOf(content.guilds[g], p, g) >= 0;
    }),
    errand: () => state.quests.some((q) => q.state === 'active' && state.entities.get(q.giver)?.npc?.ward === ward.name && state.entities.get(q.giver)?.npc?.locationId === loc.id),
    company: () => ctx.query.near(p.pos.x, p.pos.y, 14).some((o) => isFollower(content, o) && o.npc?.locationId === loc.id && (o.npc.ward === ward.name || content.rules.law.watch.includes(o.npc.role))),
    prisoner: () => ctx.query.near(p.pos.x, p.pos.y, 14).some((o) => !o.dead && o.ai?.bound?.by === p.id),
  };
  return ward.keep.passes.find((k) => holds[k]());
}

/** Notes the district each traveller is in (`player.ward`) and tells them on coming into one: its sign the first time that visit, and whether they are let by. */
export function crossWards(ctx: SimContext, players: readonly Entity[], laid: (loc: Location) => Laid | null): void {
  const { state, content } = ctx;
  if (state.tick % EVERY !== 0) return;
  const land = content.realms[state.realm]?.ground === 'surface';
  for (const p of players) {
    const pl = p.player;
    if (!pl) continue;
    const loc = land ? state.locations.find((l) => content.sites[l.kind]?.layout.shape === 'city' && Math.hypot(p.pos.x - l.pos.x, p.pos.y - l.pos.y) < l.radius) : undefined;
    const at = loc && laid(loc)?.districtAt;
    if (!loc || !at) {
      if (pl.ward) delete pl.ward;
      continue;
    }
    const was = pl.ward?.place === loc.id ? pl.ward : undefined;
    const here = (dx: number, dy: number): string | undefined => at(Math.floor(p.pos.x + dx), Math.floor(p.pos.y + dy))?.name;
    const stays = was && [[0, 0], [EDGE, 0], [-EDGE, 0], [0, EDGE], [0, -EDGE]].some(([dx = 0, dy = 0]) => here(dx, dy) === was.name);
    const name = stays ? was.name : here(0, 0);
    const def = content.districts[name ?? ''];
    if (name === undefined || !def) continue;
    const w = was ?? (pl.ward = { place: loc.id, name: '', told: [] });
    const came = w.name !== name;
    if (came) {
      w.name = name;
      delete w.broke;
    }
    const kept = !!def.keep && (def.keep.when !== 'night' || isNight(content.rules.day, state.weather));
    const pass = kept ? passOf(ctx, p, loc, def) : undefined;
    const barred = kept && !pass;
    const turned = barred !== !!w.barred;
    if (barred) w.barred = true;
    else delete w.barred;
    const T = content.talk.law;
    const words: string[] = [];
    if (came && !w.told.includes(name)) {
      w.told.push(name);
      words.push(fillText(def.sign, { place: loc.name }));
    }
    if (barred && (came || turned)) {
      const ways = def.keep!.passes.map((k) => T.passes[k].need);
      words.push(fillText(T.barred, { ways: `${ways.slice(0, -1).join(', ')} or ${ways.at(-1)}` }));
    } else if (came && pass) words.push(T.passes[pass].let);
    if (words.length) ctx.emit({ type: 'notice', player: p.id, text: words.join(' ') });
    if (came || (turned && barred)) ctx.emit({ type: 'ward', player: p.id, name, barred, x: p.pos.x, y: p.pos.y });
    if (def.sanctuary && !w.broke) standDown(ctx, p, loc);
  }
}

/** The watch puts up its blades at a sanctuary's edge: what is owed still stands, and they will be waiting outside. */
function standDown(ctx: SimContext, p: Entity, loc: Location): void {
  const L = ctx.content.rules.law;
  for (const g of ctx.query.near(p.pos.x, p.pos.y, L.see * 2)) {
    if (!g.ai || !g.npc || g.npc.locationId !== loc.id || !L.watch.includes(g.npc.role)) continue;
    if (g.ai.arrest?.who === p.id) delete g.ai.arrest;
    if ((g.ai.feels?.[p.id] ?? 0) >= 0) continue;
    delete g.ai.feels?.[p.id];
    if (g.ai.target === p.id) g.ai.target = null;
    g.ai.think = 0;
  }
}

/** Blood shed in a sanctuary by a traveller: it shelters them no longer. */
export function breakPeace(ctx: SimContext, p: Entity): void {
  const w = p.player?.ward;
  if (!w || w.broke || !wardWays(ctx.content, p)?.sanctuary) return;
  w.broke = true;
  ctx.emit({ type: 'notice', player: p.id, text: ctx.content.talk.law.peace });
}
