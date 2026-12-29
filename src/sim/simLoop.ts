// Simulation class: step order, commands, realm travel, wipe check, prediction (C)
import { nightFires } from './nightFires';
import { looksStep } from './looks';
import { CONTENT, setAirGround, setAirMoisture, setAirWater } from '../content';
import { waterSpot } from './world/water';
import { type Command, type Departure, type InputSnapshot, type SimContext, type SimEvent, type SimState, type SimSystem, type WorldSampler } from '../types';
import { LatticeSampler, generateLatticeChunk } from './world/underworld';
import { InputQueues } from './inputQueue';
import { RealmSampler } from './realmSampler';
import { Watchers } from './awake';
import { Matter, Terrain, VolumeStore, WorldTiles, createWorldSystem, raidSystem, travelSystem, unloadFarChunks } from './world';
import { SpatialHash, physicsSystem } from './physics';
import { turnSystem } from './ai';
import { Ahead } from './ahead';
import { applyCheat, cheatSystem } from './cheats';
import { cheatDef } from '../content/cheats';
import { deserialize, serialize } from './persistence';
import { ecologySystem } from './ecology';
import { effectsSystem } from './effects';
import { generateChunk } from './world/chunkgen';
import { fallThrough } from './fallThrough';
import { interactionSystem } from './interaction';
import { magicSystem } from './magic';
import { endTick, makeContext } from './simContext';
import { type Roster, joinPlayer, leavePlayer, parkPlayers, takeInput } from './roster';
import { meleeSystem } from './melee';
import { putActive, swapRealm, takeActive } from './world/realms';
import { type Crossing, arrive, checkWipe, travel } from './travel';
import { type RealmPack, landOf, worldOfPack } from './persistence/realmPack';
import { playerSystem } from './player';
import { rpgSystem } from './rpg';
import { craftSystem, seaWay, skyWay } from './craft';
import { groundWay, placeSystem } from './places';
import { groupSystem } from './groupSystem';
import { foresee } from './foresight';
import { barkSystem, newsSystem, sceneStep, scoreSystem, socialSystem, talk, tuneSystem } from './social';
import { statusSystem } from './statuses';
import { pressTrails } from './trails';
import { burnHeld } from './heldReact';
import { endActs } from './acting';
import { rescues } from './rescue';
import { burnWood } from './hearthwood';
import { weatherSystem } from './weather';
import { standsStill } from './scenes';

export { createState } from './simState';

/** How travelling groups are about near a traveller, by their kind's `way` (rules.groups.ways). */
export const GROUP_WAYS = { sky: skyWay, sea: seaWay, ground: groundWay };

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
  /** The early part of the step to come (see `ahead`). */
  private readonly early: Ahead;
  private ctx: SimContext;
  private inputs = new InputQueues();
  /**
   * Co-op where the party may part (src/party): asked whenever a way into another realm is taken. Left unset (solo,
   * or a guest's copy), the whole party goes together as ever.
   */
  crossing: Crossing | undefined;
  /** Travellers who left the realm this tick for one this game does not run (`crossing` said 'out'). */
  private departures: Departure[] = [];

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
    this.early = new Ahead(this.ctx, this.tiles, () => this.open(), [weatherSystem, createWorldSystem(this.terrain, this.tiles)]);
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
    const host = { state: this.state, tiles: this.tiles, matter: this.matter, query: this.query, watchers: this.watchers };
    return makeContext({ ...host, events: () => this.events, parting: () => this.crossing !== undefined });
  }

  private buildSystems(): SimSystem[] {
    return [
      // Before these, whenever there was time for it: weather, world and every creature's thinking (sim/ahead.ts).
      playerSystem,
      cheatSystem,
      endActs,
      rescues,
      turnSystem,
      meleeSystem,
      magicSystem,
      physicsSystem,
      pressTrails,
      interactionSystem,
      statusSystem,
      burnHeld,
      effectsSystem,
      // After effects: this tick's kills and blows are still in the queues for side and personal memories.
      ecologySystem,
      travelSystem,
      burnWood,
      nightFires,
      raidSystem,
      rpgSystem,
      craftSystem,
      // Travelling groups: each way of being about near a traveller is its folder's own.
      (ctx) => groupSystem(ctx, GROUP_WAYS),
      looksStep,
      socialSystem,
      tuneSystem,
      newsSystem,
      scoreSystem,
      sceneStep,
      placeSystem,
      barkSystem,
      // Again on purpose: talk and crafting face people too; both passes share one tick's turning (ai/gait.ts).
      turnSystem,
    ];
  }

  enqueue(cmd: Command): void {
    this.commands.push(cmd);
  }

  /**
   * Between steps: works on the early part of the next one while `more` says so (left out: to its end). Nobody need call
   * it; a step does what is left of it itself, with the very same outcome. True once nothing is left to do ahead.
   */
  ahead(more?: () => boolean): boolean {
    return this.early.run(more);
  }

  /** How a step starts: who came and went, who is near whom and where everything is. */
  private open(): void {
    const { state } = this;
    this.applyCommands();
    this.watchers.refresh(state, CONTENT.rules.awake, CONTENT.rules.lod.pace);
    this.query.rebuild(state.entities.values(), state.tick, CONTENT.rules.lod.rest);
  }

  /** Advance one fixed 50 ms tick. Returns everything that happened. */
  step(): SimEvent[] {
    const { state } = this;
    this.early.run();
    state.tick++;
    for (const e of state.entities.values()) e.age++;
    // Most things lie where they lay, and `prev` says so already.
    for (const e of this.query.stirring()) {
      e.prev.x = e.pos.x;
      e.prev.y = e.pos.y;
      e.prevZ = e.z;
    }
    this.early.take();
    this.takeKeys();
    this.playInputs();
    this.tiles.peek = true;
    // Somebody has stopped the fight for words: nothing moves but the talk.
    if (standsStill(state)) {
      talk(this.ctx);
      sceneStep(this.ctx);
      this.tiles.peek = false;
      return this.takeEvents();
    }
    for (const sys of this.systems) sys(this.ctx);
    this.tiles.peek = false;
    checkWipe(this.ctx);
    fallThrough(this.ctx, this.query, this.crossing && this.departures);
    travel(this.ctx, this.tiles, this.query, this.crossing, this.departures);

    return this.takeEvents();
  }

  private takeEvents(): SimEvent[] {
    endTick(this.state, this.tiles, this.events);
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Who left this realm since last asked, for the realms they went to (see `crossing`). */
  takeDepartures(): Departure[] {
    return this.departures.splice(0);
  }

  /** Travellers from another realm come into this one (see travel.ts `arrive`): each plays again once they join. */
  arrive(d: Departure): void {
    this.early.close();
    arrive(this.ctx, this.tiles, this.query, d);
  }

  /**
   * Into another realm with nobody: the realm we stand in is let go with everything still in it (handed to the friend who
   * runs it from now on), or set aside (`keep`). Then the travellers arrive and join.
   */
  enterRealm(to: string, keep: boolean): void {
    const { state } = this;
    this.early.close();
    this.setAsideOrLetGo(keep);
    const left = takeActive(state);
    if (keep) state.stash[state.realm] = left;
    const next = state.stash[to];
    swapRealm(state, to, false);
    if (next) {
      const away = Math.max(0, state.tick - next.leftAt);
      if (away > 0) state.catchUp = Math.min(away, 200);
      else delete state.catchUp;
    }
    this.settle();
  }

  /**
   * A realm another game of the party ran comes here to play (`pack`, realmPack.ts): the realm we stand in is let go
   * (handed on) or set aside (`keep`). Everyone of it waits set aside in it until they join again.
   */
  enterPack(pack: RealmPack, keep: boolean): void {
    const { state } = this;
    this.early.close();
    this.setAsideOrLetGo(keep);
    const left = takeActive(state);
    if (keep) state.stash[state.realm] = left;
    const w = worldOfPack(pack, (seed, cx, cy, realm) => Simulation.regenChunk(seed, cx, cy, realm), () => Simulation.newVolume());
    delete state.stash[pack.realm];
    putActive(state, pack.realm, w.world);
    state.asleep = new Map(w.asleep);
    Object.assign(state.absent, w.absent);
    Object.assign(state, landOf(pack, pack.realm));
    delete state.catchUp;
    this.settle();
  }

  /** Characters still playing in the realm we leave: set aside in it (`keep`), or gone with it to whoever runs it now. */
  private setAsideOrLetGo(keep: boolean): void {
    if (keep) {
      this.parkPlayers();
      return;
    }
    for (const id of Object.values(this.state.players)) this.state.entities.delete(id);
    this.state.players = {};
    this.inputs.clear();
  }

  /** After the loaded realm changed under the systems: tiles read afresh, things found again. */
  private settle(): void {
    this.tiles.resetCache();
    this.query.rebuild(this.state.entities.values());
    this.events.push({ type: 'realmChanged', realm: this.state.realm, x: 0, y: 0 });
  }

  /** A guest's copy follows the host into another realm (the host announces it with `realmChanged`). */
  followRealm(to: string): void {
    if (to === this.state.realm || !CONTENT.realms[to]) return;
    swapRealm(this.state, to);
    this.tiles.resetCache();
  }

  private applyCommands(): void {
    const { state } = this;
    const cmds = this.commands;
    this.commands = [];
    for (const c of cmds) {
      switch (c.type) {
        case 'join':
          joinPlayer(this.roster(), c);
          break;
        case 'leave':
          leavePlayer(this.roster(), c);
          break;
        case 'input':
          takeInput(this.roster(), c);
          break;
        case 'cheat': {
          const id = state.players[c.playerId];
          const e = id !== undefined ? state.entities.get(id) : undefined;
          const def = cheatDef(c.cheat);
          if (e?.player && def) applyCheat(this.ctx, e, def, c.value);
          break;
        }
      }
    }
  }

  /** The keys that came since the step's early part began; whoever comes, goes or cheats waits for the next. */
  private takeKeys(): void {
    const cmds = this.commands;
    this.commands = cmds.filter((c) => c.type !== 'input');
    for (const c of cmds) if (c.type === 'input') takeInput(this.roster(), c);
  }

  /** Each player plays one waiting input per tick (see InputQueues.play). */
  private playInputs(): void {
    const { state } = this;
    for (const [pid, id] of Object.entries(state.players)) {
      const p = state.entities.get(id)?.player;
      if (p) p.input = this.inputs.play(pid, p.input);
    }
  }

  /** The world was loaded: every character in it is set aside until their traveller joins again (see roster.ts). */
  parkPlayers(): void {
    this.early.close();
    parkPlayers(this.roster());
  }

  /**
   * A guest moving its own traveller straight away instead of waiting for the host: one tick of
   * walking, jumping, gliding and bumping into things, using exactly the host's rules but touching
   * nothing else (no creatures, no events, no shared randomness). The host's answer replaces it
   * when it arrives; main.ts then replays the inputs the host has not seen yet.
   */
  predict(playerId: string, input: InputSnapshot): SimEvent[] {
    return foresee(this.ctx, this.state, playerId, input);
  }

  /** A guest's copy of the world: forget untouched land far from us (the host does this in its world system). */
  trimAround(x: number, y: number): void {
    unloadFarChunks(this.state, [{ x, y }], this.tiles);
  }

  private roster(): Roster {
    return { state: this.state, ctx: this.ctx, tiles: this.tiles, terrain: this.terrain, inputs: this.inputs, events: this.events };
  }
}
