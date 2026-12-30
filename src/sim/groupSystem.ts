// Every travelling group, sky or ground, each look: needs grow, legs go on by the clock far off, and the nearest are made real by their way near a traveller
import type { Entity, Group, Groups, GroupWay, SimContext, Vec2 } from '../types';
import { fillText, ticksPerHour } from '../content';
import { doneWith } from './rivals';
import { climbOut, closeBook, goHome, setOut } from './rivalKeep';
import { landRealm, onLand } from './homes';
import { dropMarks, goByMarks, showMarks } from './trailMarks';
import { settleNotes } from './places/placeSystem';
import { arrive, finish, groupAt, lose, muster, newGroup, setOff } from './groupClock';
import { choose, dice } from './groupChoice';
import { layOut } from './delving';
import { weatherbound } from './adrift';

/**
 * Each group is one record (types/groups.ts). Far from every traveller it goes a straight leg by the clock: nothing is
 * stepped, nothing built, one roll at each arrival. A traveller in the land realm coming within its way's `show` has it
 * built there by its way (`ways`, wired in sim/simLoop.ts: a ship and crew, or people and a camp), nearest first and at
 * most `most` of a way at once; that way keeps it and folds it back once nobody is near. Every realm keeps its own: out
 * of the land realm, the land's go on as ever (one that was about waits with its realm), and so do those of the realm the
 * party is in. Kinds with no fixed home (`near`) are only about while a traveller is somewhere round them.
 */
export function groupSystem(ctx: SimContext, ways: Readonly<Record<string, GroupWay>>): void {
  const { state, content } = ctx;
  call(ctx, ways);
  if (state.tick % content.rules.groups.every === 0) lookAtGroups(ctx, ways);
}

/** One look at every group (the system makes one each `rules.groups.every` ticks); `away`: nobody of the party is in the land. */
export function lookAtGroups(ctx: SimContext, ways: Readonly<Record<string, GroupWay>>, away = false): void {
  const { state, content } = ctx;
  const R = content.rules.groups;
  const land = content.realms[state.realm]?.ground === 'surface';
  // The land's groups go on while the party is out of it, among the land's own places and stores.
  if (!land) {
    onLand(ctx, (there) => {
      lookAtGroups(there, ways, true);
      settleNotes(there);
    });
  } else if (!state.locations.length) return;
  // (Ids are never shared between realms: a band's people and papers go by them.)
  const G = (state.groups ??= { list: [], next: land ? 0 : 1e5 });
  if (land && !away) {
    climbOut(ctx);
    setOut(ctx);
  }
  const players = away ? [] : Object.values(state.players).map((id) => state.entities.get(id)).filter((e): e is Entity => !!e && !e.dead);
  G.list = G.list.filter((g) => {
    const near = content.groups[g.kind]?.near;
    if (near) {
      if (g.live || !players.length || !far(players, groupAt(g, state.tick), near.span[1] * 2.5)) return true;
      dropMarks(ctx, g);
      return false;
    }
    if (!content.groups[g.kind]?.lone) return true;
    if (g.lost) {
      closeBook(ctx, g, content.scores.quiet);
      return false;
    }
    return !doneWith(ctx, g) || !goHome(ctx, g);
  });
  muster(ctx, G, players);
  if (!away) layOut(ctx, players);
  const grow = R.every / ticksPerHour(content);
  const live: Record<string, number> = {};
  let bodies = 0;
  const come: [Group, number][] = [];
  for (let i = 0; i < G.list.length; i++) {
    const g = G.list[i] as Group;
    if (g.lost) {
      if (state.tick >= g.end) {
        dropMarks(ctx, g);
        G.list[i] = newGroup(ctx, G.next++, g.kind, g.home);
      }
      continue;
    }
    const def = content.groups[g.kind];
    const way = def ? ways[def.way] : undefined;
    if (!def || !way) continue;
    for (const [k, r] of Object.entries(def.needs)) g.needs[k] = Math.min(1, (g.needs[k] ?? 0) + r * grow);
    if (!away && g.camps?.length) coldCamps(ctx, g, players);
    if (g.live) {
      if (!away && way.keep(ctx, g, players)) {
        live[def.way] = (live[def.way] ?? 0) + 1;
        bodies += bodiesOf(ctx, g);
      }
      continue;
    }
    if (g.stage === 'out' && state.tick >= g.end) arrive(ctx, g, true, players);
    else if (g.stage === 'there' && state.tick >= g.end && !weatherbound(ctx, g, g.to)) {
      if (dice(state, g.id, g.end ^ 0x9e).chance(content.journeys[g.journey]?.perish ?? 0)) lose(ctx, g, groupAt(g, state.tick));
      else finish(ctx, g, groupAt(g, state.tick));
    }
    if (g.lost || away) continue;
    goByMarks(ctx, g, groupAt(g, state.tick));
    const at = groupAt(g, state.tick);
    let d = Infinity;
    for (const p of players) d = Math.min(d, Math.hypot(p.pos.x - at.x, p.pos.y - at.y));
    if (d < (R.ways[def.way]?.show ?? 0)) come.push([g, d]);
  }
  for (const [g] of come.sort((a, b) => a[1] - b[1])) {
    const w = content.groups[g.kind]?.way ?? '';
    const n = bodiesOf(ctx, g);
    if ((live[w] ?? 0) >= (R.ways[w]?.most ?? 0) || bodies + n > R.bodies || !ways[w]?.make(ctx, g)) continue;
    live[w] = (live[w] ?? 0) + 1;
    bodies += n;
  }
  if (!away) showMarks(ctx, G, players);
}

/** No traveller within `reach` of a spot. */
const far = (players: readonly Entity[], at: Vec2, reach: number): boolean => players.every((p) => Math.hypot(p.pos.x - at.x, p.pos.y - at.y) > reach);

/** A camp it moved on from, near a traveller now: its cold ash is there, how long ago in the reading of it, and a paper left by it. */
function coldCamps(ctx: SimContext, g: Group, players: readonly Entity[]): void {
  const { state, content } = ctx;
  const R = content.scores;
  g.camps = g.camps?.filter((c) => {
    if (!players.some((p) => Math.hypot(p.pos.x - c.x, p.pos.y - c.y) < (content.rules.groups.ways[content.groups[g.kind]?.way ?? '']?.show ?? 0)) || !ctx.tiles.loaded(c.x, c.y)) return true;
    if (ctx.tiles.info(c.x, c.y).liquid) return false;
    const days = Math.floor((state.tick - c.tick) / (24 * ticksPerHour(content)));
    ctx.spawn(R.ash, c.x, c.y, { label: fillText(R.ashLabel, { when: content.talk.gossip.when[Math.min(2, days)] ?? '' }) });
    ctx.spawn('looseItem', c.x + 0.9, c.y + 0.4, { item: { id: `${R.paper}#${g.id}`, count: 1 } });
    return false;
  });
  if (!g.camps?.length) delete g.camps;
}

/** People a group puts about: its ship's company, or its members. */
const bodiesOf = (ctx: SimContext, g: Group): number => ctx.content.groups[g.kind]?.ship?.posts.length ?? g.size ?? 1;

/** The cheat: a group of the kind asked for sets off from a spot its way's `call` metres to the side of whoever called, made at once. */
function call(ctx: SimContext, ways: Readonly<Record<string, GroupWay>>): void {
  const { state, content } = ctx;
  const ask = state.cheats?.callGroup;
  if (!ask) return;
  delete state.cheats?.callGroup;
  const by = state.entities.get(ask.by);
  const def = content.groups[ask.kind];
  const way = def ? ways[def.way] : undefined;
  if (!by || !def || !way || !state.locations.length || (def.realm ?? landRealm(content)) !== state.realm) return;
  const G: Groups = (state.groups ??= { list: [], next: def.realm ? 1e5 : 0 });
  let g = G.list.find((o) => o.kind === ask.kind && !o.lost && !o.live);
  if (!g) G.list.push((g = newGroup(ctx, G.next++, ask.kind, { x: by.pos.x, y: by.pos.y })));
  const side = by.angle + Math.PI / 2;
  const off = content.rules.groups.ways[def.way]?.call ?? 60;
  const at = { x: by.pos.x + Math.cos(side) * off, y: by.pos.y + Math.sin(side) * off };
  setOff(ctx, g, choose(ctx, g, at), at);
  way.make(ctx, g);
}
