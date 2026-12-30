// The party's whole world for the save: the save host's own, with every realm its friends run as last heard of
import type { Departure, Entity, RealmWorld, SimState } from '../types';
import { Simulation } from '../sim';
import { type RealmPack, landOf, readRealmPack, worldOfPack } from '../sim/persistence/realmPack';
import type { Runner } from './runner';

/** What the save host's desk works on: the game's world (main.ts may swap it for another) and our own player id. */
export interface HomeGame {
  sim(): Simulation;
  readonly local: string;
}

/**
 * Our world with every realm a friend runs set aside in it, as the save keeps realms we are not in: from the runner's
 * newest copy, else as it was handed out. Travellers between realms (`moving`) wait in the realm they were going to,
 * at its way. Shares the live world's parts: save it at once and let it go.
 */
export function wholeWorld(state: SimState, runners: readonly Runner[], moving: readonly Departure[]): SimState {
  if (runners.length === 0 && moving.length === 0) return state;
  const stash: Record<string, RealmWorld> = { ...state.stash };
  const absent: Record<string, Entity> = { ...state.absent };
  const shared = { factions: state.factions, journal: state.journal, quests: state.quests, nextQuestId: state.nextQuestId, homes: state.homes ?? [] };
  let land: ReturnType<typeof landOf> = {};
  for (const r of runners) {
    if (r.realm === state.realm) continue;
    const p: RealmPack | null = (r.copy.n > 0 ? r.copy.pack(shared) : null) ?? readRealmPack(r.start);
    if (!p) continue;
    const w = worldOfPack(p, (seed, cx, cy, realm) => Simulation.regenChunk(seed, cx, cy, realm), () => Simulation.newVolume());
    for (const [, list] of w.asleep) w.world.entities.push(...list);
    stash[r.realm] = w.world;
    land = { ...land, ...landOf(p, r.realm) };
    Object.assign(absent, w.absent);
    waitAt(absent, stash[r.realm], [...(r.order?.arrive ?? []), ...r.queued]);
  }
  waitAt(absent, null, moving);
  return { ...state, stash, absent, ...land };
}

/** Travellers not yet set down: their characters wait at the way they took, in the realm it leads to (with what came). */
function waitAt(absent: Record<string, Entity>, world: RealmWorld | null | undefined, deps: readonly Departure[]): void {
  for (const d of deps) {
    for (const [pid, e] of Object.entries(d.players)) {
      if (!e.player) continue;
      absent[pid] = { ...e, pos: { x: d.ticket.x, y: d.ticket.y }, player: { ...e.player, leftIn: d.ticket.to } };
    }
    if (world) world.entities.push(...d.things);
  }
}
