// One game's side of co-op as the front end uses it: which world we play in, whose player we are, one tick as host or guest
import { applySharedLog } from './net/messages';
import { GuestView } from './net/prediction';
import { PartyDesk } from './party/partyDesk';
import { isPartyMessage } from './party/partyMessages';
import { RealmRun, type RunOrder } from './party/realmRun';
import { GuestGround, Simulation } from './sim';
import { allResting } from './sim/rest';
import { type Command, GROUND_Z, type InputSnapshot, type Making, type SimEvent, type SimState } from './types';
import { NetSession } from './net';

/** What the front end does with what co-op gives it (the checks pass their own). */
export interface CoopHooks {
  /** Another world took this one's place (the host's world arrived): draw that one now. */
  replaced(sim: Simulation): void;
  /** Things happened that this game should show and sound. */
  react(events: SimEvent[]): void;
  /** Host: a friend asked for a cheat (the host's settings decide). */
  guestCheat(c: Extract<Command, { type: 'cheat' }>): void;
  /** Guest: the host's world has arrived and we are in it. */
  joined(): void;
}

/** A guest forgets far-away land this often (ms). */
const TRIM_MS = 5000;

/**
 * The co-op half of main.ts, kept apart so the checks can run whole sessions (a host and friends over roads made in
 * memory) through exactly the code the game runs. Solo and host: the real sim. Guest: a copy of the host's, moved by
 * its updates, with our own movement foreseen on top.
 */
export class CoopPlay {
  localPlayerId = 'local';
  /** Guest: our own foreseen movement over the host's updates. */
  private readonly view = new GuestView();
  /** Guest: ground made ready ahead of us. */
  private readonly ground = new GuestGround();
  /** Guest: when we last forgot far-away land (ms). */
  private trimmedAt = 0;
  /** Save host of a party that may split (src/party): who runs which realm. */
  desk: PartyDesk | null = null;
  /** We run one realm for the party (its save host has the rest). */
  run: RealmRun | null = null;
  /** Who we play as with the party (to come back in through its door). */
  private code = '';
  /** Who the sleepers here were last told they wait for. */
  private waiting = '';
  private name = '';
  private making: Making | undefined;

  constructor(
    public sim: Simulation,
    public net: NetSession,
    private readonly hooks: CoopHooks,
  ) {}

  get guest(): boolean {
    return this.net.status.role === 'guest';
  }

  /** Every traveller in the world we run is lying down, and in the realms friends run too: it may run fast (a guest's host decides for it). */
  get restFast(): boolean {
    if (this.guest || !allResting(this.sim.state)) return false;
    const part = this.run ?? this.desk;
    return !part || part.pace.may(part.restElsewhere());
  }

  /** This game holds the whole world and may save it (solo, or the party's save host; not a guest or a realm's runner). */
  get keepsSave(): boolean {
    return !this.guest && this.run === null;
  }

  /** The world to save: ours, with every realm friends run for the party as last heard of. Save it at once. */
  wholeWorld(): SimState {
    return this.desk?.wholeWorld() ?? this.sim.state;
  }

  replace(next: Simulation): void {
    this.sim = next;
    this.hooks.replaced(next);
  }

  /** Play here (solo) or, with `host`, open the gates to friends at once, as `localPlayerId` 'local'. */
  play(name: string, making: Making | undefined, host: boolean): void {
    this.localPlayerId = 'local';
    this.sim.enqueue({ type: 'join', playerId: 'local', name, making });
    if (host) this.openGates();
  }

  /** Friends may come in from now on. */
  openGates(): void {
    this.desk = new PartyDesk(this.net, { sim: () => this.sim, local: 'local' });
    this.net.startHost((c) => this.sim.enqueue(c), () => this.sim.save(), (c) => this.hooks.guestCheat(c), this.desk.door());
  }

  /** Join a friend's world by its code. Nothing changes here until their world arrives. */
  join(code: string, name: string, making?: Making): void {
    this.code = code;
    this.name = name;
    this.making = making;
    // Everything below is for this session only: once we run a realm ourselves, the old link's words are no longer ours.
    const net = this.net;
    const mine = (): boolean => this.net === net;
    net.join(code, name, {
      welcome: (playerId, save) => {
        if (!mine()) return;
        const s = Simulation.fromSave(save);
        if (!s) return;
        this.localPlayerId = playerId;
        this.view.reset();
        this.replace(s);
        this.hooks.joined();
      },
      shared: (log) => {
        if (mine()) applySharedLog(this.sim.state, log);
      },
      beforeSnapshot: () => {
        if (mine()) this.view.before(this.sim.state, performance.now());
      },
      snapshot: (snap) => {
        if (mine()) this.view.adopt(this.sim, this.localPlayerId, snap, performance.now());
      },
      party: (msg) => {
        if (mine() && isPartyMessage(msg) && msg.k === 'run') this.runRealm(msg, code);
      },
      events: (events) => {
        if (!mine()) return;
        for (const e of events) {
          if (e.type === 'realmChanged') this.sim.followRealm(e.realm);
          else if (e.type === 'tileChanged') {
            this.sim.tiles.setCell(e.x, e.y, e.cell);
            this.view.changed(this.sim, (x, y, z) => z === GROUND_Z && x === e.x && y === e.y);
          } else if (e.type === 'volumeChanged') {
            const b = e.brick;
            this.sim.state.volume.importBrick(b);
            this.view.changed(this.sim, (x, y, z) => z !== GROUND_Z && x >> 4 === b.bx && y >> 4 === b.by && z >> 4 === b.bz);
          }
        }
        this.hooks.react(this.view.events(events, performance.now()));
      },
    }, making);
  }

  /** The party's save host asked us to run a realm: from now on we host it, and the old link to the save host is let go. */
  private runRealm(order: RunOrder, code: string): void {
    let run: RealmRun;
    try {
      run = new RealmRun(order, { meeting: this.net.meeting, code, coop: this.net.coop, myId: this.net.myId, name: this.name, cheat: (c) => this.hooks.guestCheat(c) });
    } catch (err) {
      console.warn('could not take on a realm for the party', err);
      return;
    }
    this.net.leave();
    this.net = run.session;
    this.run = run;
    this.localPlayerId = order.player;
    this.view.reset();
    this.replace(run.sim);
  }

  /** One 50 ms tick with this game's keys. Solo/host: run the world and send what happened. Guest: send the keys and move ourselves at once. */
  tick(input: InputSnapshot, fast = false): void {
    if (this.guest) {
      this.net.sendInput(input);
      this.hooks.react(this.view.tick(this.sim, this.localPlayerId, input, performance.now()));
      this.ground.ready(this.sim, this.localPlayerId);
      return;
    }
    this.sim.enqueue({ type: 'input', playerId: this.localPlayerId, input });
    // The party's save host decides where travellers go when a way is taken (a runner's own sim sends them all on).
    if (this.desk) this.sim.crossing = this.desk.travel.crossing;
    const events = this.sim.step();
    if (this.desk) for (const d of this.sim.takeDepartures()) this.desk.travel.departed(d);
    const part = this.run ?? this.desk;
    if (fast && part) part.pace.ran++;
    this.sayWaiting(events);
    this.net.broadcast(this.sim.state, events);
    this.desk?.tick();
    this.run?.after(events, fast);
    this.hooks.react(events);
    if (this.run?.done) this.leaveRun(this.run);
  }

  /** Between steps, solo or host: works on the next one while `more` says so (Simulation.ahead). A guest has no steps to run. */
  ahead(more: () => boolean): boolean {
    return this.guest || this.sim.ahead(more);
  }

  /** Everyone in our realm lies down but somebody elsewhere is up: the sleepers are told who the night waits for. */
  private sayWaiting(events: SimEvent[]): void {
    const part = this.run ?? this.desk;
    const up = part && allResting(this.sim.state) ? part.restElsewhere().flatMap((r) => r.awake).join(', ') : '';
    if (up === this.waiting) return;
    this.waiting = up;
    if (up) for (const id of Object.values(this.sim.state.players)) events.push({ type: 'notice', player: id, text: `The night goes slowly until ${up} lies down too.` });
  }

  /** Our turn running a realm is over: we come back in through the party's door, as everyone of the realm did. */
  private leaveRun(run: RealmRun): void {
    this.run = null;
    // What we owe the save host and the friends' last word (sent on) go out before the roads are let go: with the
    // save host's road down, we wait a while for it to come back.
    const since = performance.now();
    const finish = (): void => {
      if (run.unsent() === 0 || performance.now() - since > 10_000) run.end();
      else setTimeout(finish, 500);
    };
    setTimeout(finish, 2500);
    const net = new NetSession(run.session.meeting);
    net.coop = run.session.coop;
    net.myId = run.session.myId;
    this.net = net;
    this.join(this.code, this.name, this.making);
  }

  /** Once a drawn frame (`now`, ms), while playing. Guest: forget far land now and then, place others between updates. */
  frame(now: number): void {
    if (!this.guest) return;
    if (now - this.trimmedAt > TRIM_MS) {
      this.trimmedAt = now;
      const id = this.sim.state.players[this.localPlayerId];
      const self = id !== undefined ? this.sim.state.entities.get(id) : undefined;
      if (self) this.sim.trimAround(self.pos.x, self.pos.y);
    }
    this.view.present(this.sim.state, now);
    this.hooks.react(this.view.due(now));
  }
}
