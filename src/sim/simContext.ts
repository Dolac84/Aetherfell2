// The shared context every system is handed each tick (world, queues, spawning, dropping, breaking), and the tick's end sweep
import { type Entity, type LooseStack, type SimContext, type SimEvent, type SimState, type SpawnInit, TICK_DT, type ThingId, type Volume, type VolumeBrick, type VolumeBrickData, unpackKey } from '../types';
import type { Matter, WorldTiles } from './world';
import type { SpatialHash } from './physics';
import type { Watchers } from './awake';
import { CONTENT, isMute } from '../content';
import { breakItem } from './breakage';
import { buildStructure } from './structures';
import { dress, makeEntity } from './templates';
import { makeRng } from './simState';

/** What the Simulation lends its context: `events` is read afresh because each tick starts a new list. */
export interface ContextHost {
  state: SimState;
  tiles: WorldTiles;
  matter: Matter;
  query: SpatialHash;
  watchers: Watchers;
  events: () => SimEvent[];
  parting: () => boolean;
}

export function makeContext(h: ContextHost): SimContext {
  const { state } = h;
    const rng = makeRng(state);
    const spawn = (thing: ThingId, x: number, y: number, init?: SpawnInit): Entity => {
    const e = makeEntity(CONTENT, state.nextEntityId++, thing, x, y, init);
    // Stand on the ground from the first tick (senses and path finding look from the feet), unless told a height.
    if (init?.z === undefined) e.z = e.prevZ = h.tiles.ground(x, y);
    dress(CONTENT, e, rng);
    state.entities.set(e.id, e);
    h.query.track(e);
    return e;
  };
  const ctx: SimContext = {
    state,
    get parting(): boolean {
      return h.parting();
    },
    tiles: h.tiles,
    matter: h.matter,
    query: h.query,
    rng,
    dt: TICK_DT,
    content: CONTENT,
    // Things on ground not loaded yet wait for it (acting there would make it, a stall mid-step).
    awake: (x, y) => h.watchers.awake(x, y) && h.tiles.loaded(x, y),
    every: (x, y) => h.watchers.every(x, y),
    emit: (e) => {
      // Silenced, nobody says or growls anything, whatever moved them to.
      const mouth = e.type === 'say' ? e.speaker : e.type === 'growl' || e.type === 'mood' ? e.entity : undefined;
      if (mouth !== undefined && isMute(CONTENT, state.entities.get(mouth)?.status ?? {})) return;
      h.events().push(e);
    },
    get heard(): readonly SimEvent[] {
      return h.events();
    },
    // With a seed the building comes out the same wherever and whenever it is raised.
    build: (def, site, seed) => buildStructure(def, state.volume, seed === undefined ? site : { ...site, seed }, seed === undefined ? rng : makeRng({ rng: seed | 0 })),
    spawn,
    dropItems: (x: number, y: number, z: number, items: readonly LooseStack[], site?: number): void => {
      for (const s of items) {
        const a = rng.range(0, Math.PI * 2);
        const v = rng.range(1, 2.6);
        spawn('looseItem', x, y, { z, prevZ: z, vz: rng.range(2.5, 4.5), vel: { x: Math.cos(a) * v, y: Math.sin(a) * v }, item: { id: s.id, count: s.count }, ...(s.alight ? { alight: true as const, ...(s.litBy !== undefined ? { litBy: s.litBy } : {}) } : {}), ...(site !== undefined ? { site } : {}) });
      }
    },
    breakItem: (item, x, y, z, by, entity) => breakItem(ctx, item, x, y, z, by, entity),
  };
  return ctx;
}

/** A changed brick's event. It is packed only when someone reads it (a friend to send it to): alone, nobody does. */
function brickEvent(volume: Volume, b: VolumeBrick): SimEvent {
  let data: VolumeBrickData | undefined;
  return {
    type: 'volumeChanged',
    get brick() {
      return (data ??= volume.exportBrick(b));
    },
  };
}

export function endTick(state: SimState, tiles: WorldTiles, events: SimEvent[]): void {
  // End of tick: clear shared one-tick queues, remove the dead, publish tile changes.
  state.queues.use = [];
  state.queues.kills = [];
  state.queues.calls = [];
  for (const e of state.entities.values()) {
    if (!e.dead) continue;
    if (e.player) e.dead = false;
    else {
      // A place's own folk leave a seat a newcomer may take (sim/places).
      if (e.npc?.seat !== undefined && e.site !== undefined) state.queues.places.push({ place: e.npc.locationId, what: 'died', seat: e.npc.seat });
      if (e.npc && e.site !== undefined && (e.status['starving'] ?? 0) > 0 && !(e.actor?.lastAttacker != null)) state.queues.places.push({ place: e.npc.locationId, what: 'starved', by: e.npc.name });
      state.entities.delete(e.id);
    }
  }
  for (const k of state.tileChanges) {
    const { x, y } = unpackKey(k);
    events.push({ type: 'tileChanged', x, y, cell: tiles.cell(x, y) });
  }
  state.tileChanges.clear();
  for (const b of state.volume.takeDirty()) events.push(brickEvent(state.volume, b));
}
