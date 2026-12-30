// A friend running one realm for a split party: hosts the players there and keeps the party's save host told (shared news, copies)
import type { Command, Departure, JournalEntry, RealmId, SimEvent, WeatherState } from '../types';
import { TICK_RATE } from '../types';
import { CONTENT } from '../content';
import { NetSession, type CoopTimes } from '../net';
import { PREFIX } from '../net/peerSetup';
import type { Meeting, Road } from '../net/roads';
import { Simulation } from '../sim';
import { RealmCopyWriter, squeezeCopy } from '../sim/persistence/realmMirror';
import { packRealm, readRealmPack, stateFromPack } from '../sim/persistence/realmPack';
import { type IdGrant, SharedOutbox, grantLeft, useGrant } from '../sim/shared';
import { CarriedRoad, sendParty } from './carried';
import { NEAR_CLOCK, type RealmRest, RestPace, awakeIn } from './partyRest';
import { type PartyMsg, SOON, asBytes, isPartyMessage } from './partyMessages';

/** A copy of the realm goes to the save host this often (ticks) at most, when the last one has gone. */
export const COPY_TICKS = 20;
/**
 * Copies use at most about this much of the line on average (bytes a second): after a big one (a city coming into
 * view) the next waits longer. The copy is only for a lost runner and the save, so it may lag a few seconds.
 */
export const COPY_RATE = 12 * 1024;
/** But never longer than this between copies (ticks): a lost runner costs the party at most a few seconds of its realm. */
export const COPY_MOST = 60;
/** Copies go in pieces of at most this (bytes), so play on the same road never waits long behind one. */
export const PIECE = 16 * 1024;
/**
 * A copy goes at most this fast (bytes a second): a whole one (after a failover or a relink) all at once would take a
 * friend's whole upload for a moment, just as it also sends the world to someone joining it.
 */
export const COPY_BURST = 64 * 1024;
const PIECE_TICKS = Math.ceil((PIECE / COPY_BURST) * 20);
/** Ask for the next id block when this share of ours is left. */
const LOW = 0.25;

export interface RunSetup {
  meeting: Meeting;
  code: string;
  coop: CoopTimes;
  /** Our own lasting co-op id, and our name (our character's, if it is new here). */
  myId: string;
  name: string;
  /** A friend here asked for a cheat (our settings decide). */
  cheat(c: Extract<Command, { type: 'cheat' }>): void;
}

/** The 'run' message as the save host sent it. */
export type RunOrder = Extract<PartyMsg, { k: 'run' }>;

/**
 * One turn of running one realm. Steps nothing itself: the game steps `sim` and broadcasts by `session` as any host
 * does, then calls `after` with what the step made. From the save host it takes the shared record, the clock's weather
 * and id blocks; to it, it sends this realm's shared news, who is here, and a running copy (realmMirror) in pieces.
 */
export class RealmRun {
  readonly realm: RealmId;
  readonly turn: number;
  readonly sim: Simulation;
  readonly session: NetSession;
  /** Our player in the realm. */
  readonly player: string;
  /** The save host said a newer turn runs this realm. */
  off = false;
  /** Our turn is over (the realm went on, or home): everyone of it was sent to the party's door, and so are we. */
  done = false;
  private joining = false;
  /** Party business waiting for the road to the save host. */
  private outbox2: PartyMsg[] = [];
  /** Travellers who left while our road to the save host was down: sent on once it has heard of them. */
  private goers: string[] = [];
  private party: Road | null = null;
  private readonly outbox: SharedOutbox;
  private readonly writer: RealmCopyWriter;
  private grant: IdGrant;
  private asked = false;
  private copyN = 0;
  private pieces: Uint8Array[] = [];
  private piece = 0;
  private squeezing = false;
  /** When the last piece of a copy went (tick). */
  private pieceAt = -Infinity;
  /** Moves on whenever copies start again from nothing: a copy squeezed before that is let go. */
  private round = 0;
  private copyAt = 0;
  /** Ticks from one copy to the next (longer after a big one). */
  private copyGap = COPY_TICKS;
  private here = '';
  private readonly carried = new Map<string, CarriedRoad>();
  /** Our realm's fast steps of sleep, and what the save host last said of the other realms'. */
  readonly pace = new RestPace();
  private others: RealmRest = { awake: ['a friend'], ran: 0 };
  /** Steps at the usual pace: what goes out by the tick goes no faster while the world runs fast. */
  private beat = COPY_TICKS;
  /** The save host's journal as last sent (records carry only its new lines). */
  private hostJournal: JournalEntry[];

  constructor(order: RunOrder, private readonly setup: RunSetup) {
    const pack = readRealmPack(asBytes(order.pack));
    if (!pack) throw new Error('the realm package would not open');
    this.realm = order.realm;
    this.turn = order.turn;
    this.player = order.player;
    this.sim = new Simulation(stateFromPack(pack, (seed, cx, cy, realm) => Simulation.regenChunk(seed, cx, cy, realm), () => Simulation.newVolume()));
    this.grant = order.grant;
    useGrant(this.sim.state, order.grant);
    this.sim.state.weather = order.weather;
    // Travellers leave our realm for the others, which the save host and other friends run.
    this.sim.crossing = () => 'out';
    for (const dep of order.arrive ?? []) this.sim.arrive(dep);
    this.joinSelf();
    this.outbox = new SharedOutbox(this.sim.state);
    this.hostJournal = order.record.journal;
    this.writer = new RealmCopyWriter(order.realm);
    this.session = new NetSession(setup.meeting);
    this.session.coop = setup.coop;
    this.session.myId = setup.myId;
    const s = this.sim;
    // Friends whose characters are not here (any more) are sent back to the party's door, which knows where they play.
    const door = (friend: string): 'in' | { go: string; wait: number } => (this.mine(friend) ? 'in' : { go: PREFIX + setup.code, wait: SOON });
    this.session.startHost((c) => s.enqueue(c), () => s.save(), setup.cheat, { code: setup.code, station: order.station, door });
    this.link();
  }

  /** Our party road to the save host (again after it drops). */
  private link(): void {
    // Once per try, however it ended (closed, errored, never opened).
    let tried = false;
    const again = (): void => {
      if (tried || this.off) return;
      tried = true;
      setTimeout(() => this.link(), 2000);
    };
    this.session.dial(PREFIX + this.setup.code, (road) => {
      road.on('open', () => {
        this.party = road;
        sendParty(road, { k: 'hello', realm: this.realm, turn: this.turn, player: this.player, from: this.outbox.next() });
        // After a lost road: everything the host may have missed, again.
        if (this.outbox.pending().length) sendParty(road, { k: 'news', realm: this.realm, turn: this.turn, news: [...this.outbox.pending()] });
        this.here = '';
        this.pace.again();
        this.restart();
        this.flush();
      });
      road.on('data', (d) => this.hear(d));
      const lost = (): void => {
        if (this.party !== road && this.party !== null) return;
        this.party = null;
        for (const c of this.carried.values()) c.shut();
        this.carried.clear();
        again();
      };
      road.on('close', lost);
      road.on('error', lost);
    }, again);
  }

  private hear(data: unknown): void {
    const raw = data as { t?: unknown; msg?: unknown };
    if (raw?.t !== 'party' || !isPartyMessage(raw.msg)) return;
    const m = raw.msg;
    const state = this.sim.state;
    if (m.k === 'record') {
      // The host's journal as it stands: the lines we had from it, then the ones it sent now.
      this.hostJournal = [...this.hostJournal.slice(0, m.journalFrom), ...m.record.journal];
      const fresh = this.outbox.rebase(state, { ...m.record, journal: this.hostJournal }, m.seen);
      if (fresh) this.tell({ k: 'news', realm: this.realm, turn: this.turn, news: [fresh] });
      this.setClock(m.weather);
    } else if (m.k === 'nap') {
      this.others = { awake: m.awake, ran: m.ran };
      this.pace.follow(m.ran);
    } else if (m.k === 'grant') {
      this.grant = m.grant;
      this.asked = false;
      useGrant(state, m.grant);
    } else if (m.k === 'again') {
      this.restart();
    } else if (m.k === 'off') {
      if (m.realm !== this.realm || m.turn !== this.turn) return;
      this.off = true;
      this.letGo();
    } else if (m.k === 'arrive') {
      this.sim.arrive(m.dep);
      this.joinSelf();
    }
    else if (m.k === 'give') {
      if (m.realm !== this.realm || m.turn !== this.turn || this.done) return;
      // The save host comes into our realm: it is handed over as it stands, and all of us come in through its door.
      this.send({ k: 'given', realm: this.realm, turn: this.turn, pack: packRealm(this.sim.state) });
      this.letGo();
    } else if (m.k === 'via') this.via(m);
  }

  /** The other realms' sleep, as one. */
  restElsewhere(): RealmRest[] {
    return [this.party?.open ? this.others : { awake: ['a friend'], ran: this.pace.ran }];
  }

  /** The party's weather; its hour too, unless ours is only a little further on (we slept a few steps more). */
  private setClock(w: WeatherState): void {
    const { weather } = this.sim.state;
    const ahead = weather.day + weather.time - (w.day + w.time);
    const near = NEAR_CLOCK / (CONTENT.rules.day.minutes * 60 * TICK_RATE);
    this.sim.state.weather = ahead > 0 && ahead < near ? { ...w, day: weather.day, time: weather.time } : w;
  }

  /** We play our own character here once it is in the realm (it may come in after us, with travellers on their way). */
  private joinSelf(): void {
    const state = this.sim.state;
    if (state.players[this.player] === undefined && state.absent[this.player] && !this.joining) {
      this.joining = true;
      this.sim.enqueue({ type: 'join', playerId: this.player, name: this.setup.name });
    }
  }

  /** A friend whose character is in our realm (playing, or set aside here). */
  private mine(friend: string): boolean {
    const state = this.sim.state;
    return !this.done && (state.players[friend] !== undefined || state.absent[friend] !== undefined);
  }

  /** Travellers left our realm: to the save host, and they knock at its door. With us among them, the realm goes too. */
  private crossed(dep: Departure): void {
    const goers = Object.keys(dep.players);
    if (!goers.includes(this.player)) {
      // They knock at the door once the save host has heard where they went (with its road down, when it is back).
      this.send({ k: 'cross', realm: this.realm, turn: this.turn, dep });
      if (this.party?.open) for (const g of goers) this.session.sendOn(g, PREFIX + this.setup.code, SOON);
      else this.goers.push(...goers);
      return;
    }
    this.send({ k: 'cross', realm: this.realm, turn: this.turn, dep, pack: packRealm(this.sim.state) });
    this.letGo();
  }

  /** Our turn is over: every friend here goes to the party's door, then so do we (CoopPlay sees `done`). */
  private letGo(): void {
    if (this.done) return;
    this.done = true;
    for (const f of this.session.friendsHere()) this.session.sendOn(f, PREFIX + this.setup.code, SOON);
  }

  /** Party business that must reach the save host: now, or as soon as its road is back. */
  private send(m: PartyMsg): void {
    this.outbox2.push(m);
    this.flush();
  }

  private flush(): void {
    const party = this.party;
    if (!party?.open) return;
    for (const m of this.outbox2.splice(0)) sendParty(party, m);
    for (const g of this.goers.splice(0)) this.session.sendOn(g, PREFIX + this.setup.code, SOON);
  }

  /** Party business not yet on its way to the save host (its road is down). */
  unsent(): number {
    return this.outbox2.length;
  }

  /** A friend's link the save host carries for them. */
  private via(m: Extract<PartyMsg, { k: 'via' }>): void {
    const party = this.party;
    if (!party) return;
    let road = this.carried.get(m.id);
    if (m.open && !road) {
      road = new CarriedRoad(m.id, party);
      this.carried.set(m.id, road);
      const r = road;
      road.on('close', () => {
        if (this.carried.get(m.id) === r) this.carried.delete(m.id);
      });
      this.session.adopt(road);
    }
    if (!road) return;
    if (m.gone) {
      this.carried.delete(m.id);
      road.shut();
    } else if (m.data !== undefined) road.hear(m.data);
  }

  private restart(): void {
    this.round++;
    this.writer.restart();
    this.pieces = [];
    this.piece = 0;
  }

  private tell(m: PartyMsg): void {
    if (this.party) sendParty(this.party, m);
  }

  /** After each step of our realm (with what it made): news, who is here, the copy, ids. */
  after(events: readonly SimEvent[], fast = false): void {
    if (!fast) this.beat++;
    const state = this.sim.state;
    for (const dep of this.sim.takeDepartures()) if (!this.done) this.crossed(dep);
    this.writer.heard(state, events);
    if (!this.party?.open || this.done) return;
    const fresh = this.outbox.take(state);
    if (fresh) this.tell({ k: 'news', realm: this.realm, turn: this.turn, news: [fresh] });
    const friends = [...new Set([...Object.keys(state.players), ...Object.keys(state.absent)])].sort();
    const here = friends.join(',');
    if (here !== this.here) {
      this.here = here;
      this.tell({ k: 'here', realm: this.realm, turn: this.turn, friends });
    }
    if (!this.asked && grantLeft(state, this.grant) < LOW) {
      this.asked = true;
      this.tell({ k: 'low', realm: this.realm, turn: this.turn });
    }
    const rest = { awake: awakeIn(state), ran: this.pace.ran };
    if (this.pace.news(rest)) this.tell({ k: 'rest', realm: this.realm, turn: this.turn, ...rest });
    this.copy(this.beat);
  }

  /** The copy a piece at a time (`COPY_BURST`); a new copy once the last has gone and `COPY_TICKS` have passed. */
  private copy(beat: number): void {
    const party = this.party;
    if (!party) return;
    if (this.piece < this.pieces.length) {
      if (!party.hasRoom() || beat - this.pieceAt < PIECE_TICKS) return;
      this.pieceAt = beat;
      const bytes = this.pieces[this.piece];
      if (bytes) this.tell({ k: 'copy', realm: this.realm, turn: this.turn, n: this.copyN, i: this.piece, of: this.pieces.length, bytes });
      this.piece++;
      return;
    }
    if (this.squeezing || beat - this.copyAt < this.copyGap) return;
    this.copyAt = beat;
    const take = this.writer.take(this.sim.state);
    this.squeezing = true;
    const round = this.round;
    squeezeCopy(take, (bytes) => {
      this.squeezing = false;
      if (round !== this.round) return;
      if (!bytes || this.party !== party) {
        this.restart();
        return;
      }
      this.copyN = take.news.n;
      this.copyGap = Math.min(COPY_MOST, Math.max(COPY_TICKS, Math.ceil((bytes.length / COPY_RATE) * 20)));
      this.pieces = [];
      for (let at = 0; at < bytes.length; at += PIECE) this.pieces.push(bytes.slice(at, at + PIECE));
      this.piece = 0;
    });
  }

  /** Stop running the realm here: let every friend and the save host go (after anything still owed the save host). */
  end(): void {
    this.flush();
    this.off = true;
    this.party?.close();
    this.party = null;
    this.session.leave();
  }
}
