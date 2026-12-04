// Simulation class: step order, commands, realm travel, wipe check, prediction (C)
import { CONTENT, setAirGround, setAirMoisture, setAirWater } from '../content';
import { waterSpot } from './world/water';
import { breakItem } from './breakage';
import { type Command, type Entity, type InputSnapshot, type ItemStack, type SimContext, type SimEvent, type SimState, type SimSystem, type SpawnInit, TICK_DT, type ThingId, type WorldSampler, emptyInput, unpackKey } from '../types';
import { LatticeSampler, generateLatticeChunk } from './world/underworld';
import { InputQueues } from './inputQueue';
import { RealmSampler } from './realmSampler';
import { Watchers } from './awake';
import { Matter, Terrain, VolumeStore, WorldTiles, createWorldSystem, unloadFarChunks } from './world';
import { SpatialHash, physicsSystem } from './physics';
import { aiSystem } from './ai';
import { cheatSystem } from './cheats';
import { buildStructure } from './structures';
import { deserialize, serialize } from './persistence';
import { ecologySystem } from './ecology';
import { effectsSystem } from './effects';
import { generateChunk } from './world/chunkgen';
import { interactionSystem } from './interaction';
import { magicSystem } from './magic';
import { dress, makeEntity } from './templates';
import { makeRng } from './simState';
import { meleeSystem } from './melee';
import { swapRealm } from './world/realms';
import { checkWipe, travel } from './travel';
import { playerSystem } from './player';
import { rpgSystem } from './rpg';
import { craftSystem } from './craft';
import { foresee } from './foresight';
import { barkSystem, socialSystem } from './social';
import { statusSystem } from './statuses';
import { weatherSystem } from './weather';
import { applyCommand } from './simCommands';

export { createState } from './simState';


/**
 * The headless simulation. Owns system order; the only place that imports sim submodules.
 * Feed it Commands, call step() at 20 Hz, read the events it returns.
 */
export class Simulation {
  state: SimState;
  terrain: Terrain;
  tiles: WorldTiles;
  matter: Matter;
  /** What the renderer samples beyond loaded tiles: the land, or the lattice of the underworld, whichever the party is in. */
  readonly sampler: WorldSampler;
  private readonly lattice: LatticeSampler;
  private readonly watchers = new Watchers();
  readonly query = new SpatialHash();
  private commands: Command[] = [];
  private events: SimEvent[] = [];
  private systems: SimSystem[] = [];
  /** The world every system reads and writes (public so simCommands.ts applies commands). */
  ctx: SimContext;
  private inputs = new InputQueues();

  constructor(state: SimState) {
    this.state = state;
    this.terrain = new Terrain(state.seed);
    // Clouds gather over damp land: the sky reads this world's moisture (render and rain agree).
    setAirMoisture((x, y) => this.terrain.moisture(x, y));
    // Clouds ride up over hills and gather on them: the bare shape of the land, no small bumps.
    setAirGround((x, y) => this.terrain.rawGround(x, y, 3));
    // Mist gathers over rivers and lakes: how far a spot is from open water.
    setAirWater((x, y) => waterSpot(this.terrain, x, y)?.edge ?? Infinity);
    this.tiles = new WorldTiles(state, this.terrain);
    this.matter = new Matter(state, this.tiles);
    this.sampler = new RealmSampler(() => (CONTENT.realms[this.state.realm]?.ground === 'lattice' ? this.lattice : this.terrain));
    this.lattice = new LatticeSampler(state.seed);
    this.ctx = this.buildContext();
    this.systems = this.buildSystems();
  }

  static fromSave(bytes: Uint8Array): Simulation | null {
    const s = deserialize(bytes, (seed, cx, cy, realm) => Simulation.regenChunk(seed, cx, cy, realm), () => new VolumeStore());
    return s ? new Simulation(s) : null;
  }

  static newVolume(): VolumeStore {
    return new VolumeStore();
  }

  static regenChunk(seed: number, cx: number, cy: number, realm = 'overworld'): ReturnType<typeof generateChunk> {
    if (CONTENT.realms[realm]?.ground === 'lattice') return generateLatticeChunk(seed, cx, cy);
    return generateChunk(new Terrain(seed), cx, cy);
  }

  save(): Uint8Array {
    return serialize(this.state);
  }

  private buildContext(): SimContext {
    const state = this.state;
    const rng = makeRng(state);
    const events = (): readonly SimEvent[] => this.events;
    const spawn = (thing: ThingId, x: number, y: number, init?: SpawnInit): Entity => {
      const e = makeEntity(CONTENT, state.nextEntityId++, thing, x, y, init);
      // Stand on the ground from the first tick (senses and path finding look from the feet), unless told a height.
      if (init?.z === undefined) e.z = e.prevZ = this.tiles.ground(x, y);
      dress(CONTENT, e, rng);
      state.entities.set(e.id, e);
      this.query.track(e);
      return e;
    };
    return {
      state,
      tiles: this.tiles,
      matter: this.matter,
      query: this.query,
      rng,
      dt: TICK_DT,
      content: CONTENT,
      // Things on ground not loaded yet wait for it (acting there would make it, a stall mid-step).
      awake: (x, y) => this.watchers.awake(x, y) && this.tiles.loaded(x, y),
      every: (x, y) => this.watchers.every(x, y),
      emit: (e) => this.events.push(e),
      get heard(): readonly SimEvent[] {
        return events();
      },
      // With a seed the building comes out the same wherever and whenever it is raised.
      build: (def, site, seed) => buildStructure(def, state.volume, site, seed === undefined ? rng : makeRng({ rng: seed | 0 })),
      spawn,
      dropItems: (x: number, y: number, z: number, items: readonly ItemStack[]): void => {
        for (const s of items) {
          const a = rng.range(0, Math.PI * 2);
          const v = rng.range(1, 2.6);
          spawn('looseItem', x, y, { z, prevZ: z, vz: rng.range(2.5, 4.5), vel: { x: Math.cos(a) * v, y: Math.sin(a) * v }, item: { id: s.id, count: s.count } });
        }
      },
      breakItem: (item, x, y, z, by, entity) => breakItem(this.ctx, item, x, y, z, by, entity),
    };
  }

  private buildSystems(): SimSystem[] {
    return [
      weatherSystem,
      createWorldSystem(this.terrain, this.tiles),
      ecologySystem,
      playerSystem,
      cheatSystem,
      aiSystem,
      meleeSystem,
      magicSystem,
      physicsSystem,
      interactionSystem,
      statusSystem,
      effectsSystem,
      rpgSystem,
      craftSystem,
      socialSystem,
      barkSystem,
    ];
  }

  enqueue(cmd: Command): void {
    this.commands.push(cmd);
  }

  /** Advance one fixed 50 ms tick. Returns everything that happened. */
  step(): SimEvent[] {
    const { state } = this;
    state.tick++;
    this.watchers.refresh(state, CONTENT.rules.awake, CONTENT.rules.lod.pace);
    for (const e of state.entities.values()) {
      e.prev.x = e.pos.x;
      e.prev.y = e.pos.y;
      e.prevZ = e.z;
      e.age++;
    }
    this.applyCommands();
    this.playInputs();
    this.query.rebuild(state.entities.values());
    this.tiles.peek = true;
    for (const sys of this.systems) sys(this.ctx);
    this.tiles.peek = false;
    checkWipe(this.ctx);
    travel(this.ctx, this.tiles, this.query);

    // End of tick: clear shared one-tick queues, remove the dead, publish tile changes.
    state.queues.use = [];
    state.queues.kills = [];
    state.queues.calls = [];
    for (const e of state.entities.values()) {
      if (!e.dead) continue;
      if (e.player) e.dead = false;
      else state.entities.delete(e.id);
    }
    for (const k of state.tileChanges) {
      const { x, y } = unpackKey(k);
      this.events.push({ type: 'tileChanged', x, y, cell: this.tiles.cell(x, y) });
    }
    state.tileChanges.clear();
    for (const b of state.volume.takeDirty()) this.events.push({ type: 'volumeChanged', brick: state.volume.exportBrick(b) });
    const out = this.events;
    this.events = [];
    return out;
  }

  /** A guest's copy follows the host into another realm (the host announces it with `realmChanged`). */
  followRealm(to: string): void {
    if (to === this.state.realm || !CONTENT.realms[to]) return;
    swapRealm(this.state, to);
    this.tiles.resetCache();
  }

  /** Applies every command queued since the last tick (simCommands.ts). */
  private applyCommands(): void {
    const cmds = this.commands;
    this.commands = [];
    for (const c of cmds) applyCommand(this, c);
  }

  /** An event for the players, from a command handler (simCommands.ts). */
  event(e: SimEvent): void {
    this.events.push(e);
  }

  /** An input waiting for floor control, from a command handler. */
  addInput(playerId: string, input: InputSnapshot, current: InputSnapshot): void {
    this.inputs.add(playerId, input, current);
  }

  /** A left player's waiting inputs go with them. */
  forgetInputs(playerId: string): void {
    this.inputs.forget(playerId);
  }

  /** Each player plays one waiting input per tick (see InputQueues.play). */
  private playInputs(): void {
    const { state } = this;
    for (const [pid, id] of Object.entries(state.players)) {
      const p = state.entities.get(id)?.player;
      if (p) p.input = this.inputs.play(pid, p.input);
    }
  }

  /**
   * The world was loaded: every character in it is set aside until their traveller joins again,
   * so nobody stands in the world unplayed. Call before the local player joins.
   */
  parkPlayers(): void {
    const { state } = this;
    for (const [pid, id] of Object.entries(state.players)) {
      const e = state.entities.get(id);
      if (e?.player) {
        if (e.actor) e.actor.holding = null;
        e.player.dialogue = null;
        e.player.input = emptyInput(0, e.player.input.yaw);
        state.absent[pid] = e;
      }
      state.entities.delete(id);
    }
    state.players = {};
    this.inputs.clear();
  }

  /**
   * A guest moving its own traveller straight away instead of waiting for the host: one tick of
   * walking, jumping, gliding and bumping into things, using exactly the host's rules but touching
   * nothing else (no creatures, no events, no shared randomness). The host's answer replaces it
   * when it arrives; main.ts then replays the inputs the host has not seen yet.
   */
  predict(playerId: string, input: InputSnapshot): void {
    foresee(this.ctx, this.state, playerId, input);
  }

  /** A guest's copy of the world: forget untouched land far from us (the host does this in its world system). */
  trimAround(x: number, y: number): void {
    unloadFarChunks(this.state, [{ x, y }], this.tiles);
  }
}
