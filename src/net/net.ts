// Co-op transport over PeerJS: the host's gates and friends, a guest's link to its host, two roads per friend
import Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import type { CheatValue, Command, EntitySnapshot, GuestMessage, HostMessage, InputSnapshot, NetStatus, SharedLog, SimEvent, SimState } from '../types';
import { SharedLogTracker, cleanCheatValue, cleanFriendId, cleanInput, inputHasPress, isGuestMessage, isHostMessage, packFast, snapshotFor, unpackFast } from './messages';
import { PREFIX, friendId, makeCode, netProblem, peerOptions } from './peerSetup';

const SNAP_EVERY = 2;
/** A guest says "still here" this often (ms), even while its tab is in the background. */
const PING_MS = 2000;
/**
 * A guest that hears nothing from its host for this long (ms) rejoins by itself. The host snapshots 10 times a
 * second, so silence for six seconds means the fast road has died even though PeerJS has not said "close" yet
 * (it only closes on a real ICE failure, and a dead road can sit in silence well past that). Rejoining early is
 * cheaper than sitting frozen until `conn.on('close')` eventually fires, or never does.
 */
const HOST_SILENT_MS = 6000;
/** How often the guest checks that silence (ms). */
const WATCH_MS = 1000;
/**
 * How much unsent data one road may be carrying before the host stops feeding it snapshots (bytes). PeerJS pushes
 * past its own 8 MiB cap into an unbounded queue, so a slow link would otherwise bank seconds of stale snapshots
 * and turn into latency creep. A snapshot is a whole picture of the world, so dropping one costs nothing except
 * that moment: the next one replaces it.
 */
const BACKLOG_MAX = 256 * 1024;

/** True when this road is so far behind that a snapshot would only make it worse. */
function backedUp(conn: DataConnection | null): boolean {
  const dc = conn?.dataChannel;
  return !!dc && dc.bufferedAmount > BACKLOG_MAX;
}

/**
 * How long a guest waits to redial after failing (ms): doubles from 1 s to a 16 s cap, ±25% jitter so
 * two friends (or two attempts) never retry in lockstep. A coast-to-coast link drops for a few seconds at
 * a time, so the budget must outlast a bad window instead of burning three quick tries inside it.
 */
function rejoinDelay(tries: number): number {
  return Math.round(Math.min(16000, 1000 * 2 ** tries) * (0.75 + Math.random() * 0.5));
}

/**
 * Best-effort ICE restart on a link that has gone `disconnected`. `RTCPeerConnection.restartIce` exists in modern
 * browsers, but it only completes if the signalling layer carries the new offer/answer — and this PeerJS build
 * (1.5.5) negotiates SDP exactly once: `_negotiator.startConnection` is the only place an offer is made and there is
 * no `negotiationneeded` handling, so a restart here produces candidates nobody sends. The attempt costs nothing and
 * is right for a PeerJS that does renegotiate; the actual recovery is a clean new `Peer`, which is what `fail` does.
 * Returns true when the browser offered a restart at all, so the caller can say what happened.
 */
function attemptIceRestart(conn: DataConnection | null): boolean {
  const pc = conn?.peerConnection;
  if (typeof pc?.restartIce !== 'function') return false;
  try {
    pc.restartIce();
    return true;
  } catch {
    return false;
  }
}
/** Co-op timings (seconds) and tries, set from `rules.coop`. */
export interface CoopTimes {
  /** A friend whose game sends nothing for this long is let go. */
  timeout: number;
  /** Extra time a newly joined friend has before that, while their game builds the world. */
  loadGrace: number;
  /** How long a guest waits for the host's world before giving up. */
  joinWait: number;
  /** How many times a guest that was playing tries to rejoin after losing the host. */
  retries: number;
}

export interface GuestHandlers {
  welcome(playerId: string, save: Uint8Array): void;
  snapshot(snap: EntitySnapshot): void;
  events(events: SimEvent[]): void;
  /** The party's journal, quests, places and faction feelings changed. */
  shared(log: SharedLog): void;
}

/** How far around each friend things are sent to them (metres). Things are drawn up to 160 m away. */
const INTEREST = 220;

interface Guest {
  /** The sure road: ordered and reliable. Joining, presses, events, the shared record. */
  sure: DataConnection;
  /** The fast road: unordered and may drop messages. Movement and snapshots, so one late packet never holds the rest up. Packed by `packFast`. */
  fast: DataConnection | null;
  playerId: string;
  heard: number;
}

/**
 * Peer-to-peer co-op. The host runs the one true simulation; guests send their input each tick and
 * receive a compressed copy of the world on joining, then a stream of entity snapshots and events.
 * Each friend has two connections: a sure one and a fast one (see Guest). Solo play never touches the network.
 */
export class NetSession {
  status: NetStatus = { role: 'solo', code: null, peers: 0, message: '' };
  private peer: Peer | null = null;
  /** Host: friends by connection id. */
  private guests = new Map<string, Guest>();
  /** Host: fast roads that arrived before their friend said hello. */
  private earlyFast = new Map<string, DataConnection>();
  private host: DataConnection | null = null;
  private hostFast: DataConnection | null = null;
  private tickCount = 0;
  private shared = new SharedLogTracker();
  /** Host: tile changes gathered between snapshots; only the latest state of each tile is sent. */
  private tiles = new Map<string, SimEvent>();
  private pinger: ReturnType<typeof setInterval> | null = null;
  /** Guest: checks that the host has not gone silent (see HOST_SILENT_MS). */
  private watcher: ReturnType<typeof setInterval> | null = null;
  private enqueueLeave: (playerId: string) => void = () => {};
  coop: CoopTimes = { timeout: 20, loadGrace: 60, joinWait: 30, retries: 8 };
  /** Guest: the host's world has arrived at least once (so a lost link is worth rejoining). */
  private inGame = false;
  private welcomed = false;
  private retriesLeft = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Guest: when the host was last heard from (any message, either road). */
  private heardAt = 0;
  /** Guest: the current attempt's fail(), so the silence watchdog can end that exact attempt. */
  private failNow: ((why: string) => void) | null = null;

  /**
   * Become a host. Joining friends turn into commands for the sim via `enqueue`. A friend's cheat
   * request goes to `cheat`, which decides (host settings) whether to enqueue it.
   */
  startHost(enqueue: (c: Command) => void, makeSave: () => Uint8Array, cheat: (c: Extract<Command, { type: 'cheat' }>) => void = () => {}): void {
    const code = makeCode();
    this.status = { role: 'host', code, peers: 0, message: 'opening the gates…' };
    const peer = new Peer(PREFIX + code, peerOptions());
    this.peer = peer;
    this.enqueueLeave = (id) => enqueue({ type: 'leave', playerId: id });
    peer.on('open', () => {
      this.status.message = 'share the code with friends';
    });
    peer.on('error', (err) => {
      this.status.message = netProblem(err.type);
    });
    // Losing the meeting server (a network blip, or a background tab missing heartbeats) keeps friends already
    // here, but new ones could no longer find us: keep reconnecting.
    peer.on('disconnected', () => {
      this.status.message = 'lost the meeting server, reconnecting…';
      setTimeout(() => {
        if (this.peer === peer && !peer.destroyed && peer.disconnected) peer.reconnect();
      }, 3000);
    });
    peer.on('connection', (conn) => {
      if (conn.label === 'fast') {
        const g = this.guests.get(conn.peer);
        if (g) g.fast = conn;
        else this.earlyFast.set(conn.peer, conn);
      }
      conn.on('data', (data) => {
        const raw = conn.label === 'fast' ? unpackFast(data) : data;
        if (!isGuestMessage(raw)) return;
        const g = this.guests.get(conn.peer);
        if (g) g.heard = performance.now();
        if (raw.t === 'ping') return;
        if (raw.t === 'hello') {
          if (g || conn.label === 'fast') return;
          // A friend's lasting id, unless someone connected already uses it (then this connection's own id).
          const wanted = cleanFriendId(raw.id);
          const taken = [...this.guests.values()].some((o) => o.playerId === wanted);
          const playerId = wanted && !taken ? wanted : conn.peer;
          const fast = this.earlyFast.get(conn.peer) ?? null;
          this.earlyFast.delete(conn.peer);
          this.guests.set(conn.peer, { sure: conn, fast, playerId, heard: performance.now() + this.coop.loadGrace * 1000 });
          this.status.peers = this.guests.size;
          enqueue({ type: 'join', playerId, name: raw.name.slice(0, 16) || 'Friend' });
          // Save is taken after the join command is queued; the guest's player appears in the next snapshot.
          const msg: HostMessage = { t: 'welcome', playerId, save: makeSave() };
          void conn.send(msg);
          return;
        }
        if (!g) return;
        if (raw.t === 'cheat') cheat({ type: 'cheat', playerId: g.playerId, cheat: raw.cheat, value: cleanCheatValue(raw.value) ?? null });
        else enqueue({ type: 'input', playerId: g.playerId, input: cleanInput(raw.input) });
      });
      const gone = (): void => {
        const g = this.guests.get(conn.peer);
        if (conn.label === 'fast') {
          if (g?.fast === conn) g.fast = null;
          this.earlyFast.delete(conn.peer);
          return;
        }
        if (!g || g.sure !== conn) return;
        this.drop(conn.peer, g);
      };
      conn.on('close', gone);
      conn.on('error', gone);
    });
  }

  private drop(key: string, g: Guest): void {
    this.guests.delete(key);
    this.status.peers = this.guests.size;
    for (const c of [g.sure, g.fast]) {
      try {
        c?.close();
      } catch {
        // already closed
      }
    }
    this.enqueueLeave(g.playerId);
  }

  /** Host: let go of friends we have not heard from in a while (their connection died without a word). */
  private dropSilent(): void {
    const now = performance.now();
    for (const [key, g] of this.guests) if (now - g.heard > this.coop.timeout * 1000) this.drop(key, g);
  }

  /** Host: after each tick, send what happened. */
  broadcast(state: SimState, events: SimEvent[]): void {
    if (this.status.role !== 'host' || this.guests.size === 0) {
      this.tiles.clear();
      return;
    }
    this.tickCount++;
    if (this.tickCount % 20 === 0) this.dropSilent();
    // Tile changes (a big fire makes hundreds) wait for the next snapshot and are sent once per tile.
    const now: SimEvent[] = [];
    for (const e of events) {
      if (e.type === 'tileChanged') this.tiles.set(`${e.x},${e.y}`, e);
      else if (e.type === 'volumeChanged') this.tiles.set(`b${e.brick.bx},${e.brick.by},${e.brick.bz}`, e);
      else now.push(e);
    }
    const snapTick = this.tickCount % SNAP_EVERY === 0;
    if (snapTick && this.tiles.size) {
      now.push(...this.tiles.values());
      this.tiles.clear();
    }
    if (now.length) {
      // Packed once for everyone (a big fire's tile changes shrink several times over).
      const msg = packFast({ t: 'events', events: now });
      for (const g of this.guests.values()) if (g.sure.open) void g.sure.send(msg);
    }
    if (!snapTick) return;
    for (const g of this.guests.values()) {
      // A road already carrying a backlog does not get another whole-world picture on top of it: PeerJS would
      // queue it behind everything else, and every later snapshot lands later still. Skipping one costs only
      // that moment — a snapshot is not a delta, so the next one it can take replaces it outright.
      if (g.fast?.open) {
        if (!backedUp(g.fast)) void g.fast.send(packFast({ t: 'snap', snap: snapshotFor(state, g.playerId, INTEREST) } as HostMessage));
      } else if (g.sure.open && !backedUp(g.sure)) {
        const msg: HostMessage = { t: 'snap', snap: snapshotFor(state, g.playerId, INTEREST) };
        void g.sure.send(msg);
      }
    }
    const log = this.shared.next(state);
    if (log) {
      const m = packFast({ t: 'shared', log });
      for (const g of this.guests.values()) if (g.sure.open) void g.sure.send(m);
    }
  }

  /** Become a guest of a friend's world. The menu stays up until their world arrives; `status` says how it goes. */
  join(code: string, name: string, h: GuestHandlers): void {
    this.endGuest();
    this.inGame = false;
    this.retriesLeft = this.coop.retries;
    this.dial(code, name, h);
  }

  private dial(code: string, name: string, h: GuestHandlers): void {
    this.status = { role: 'guest', code, peers: 0, message: 'finding your friend…' };
    this.welcomed = false;
    const peer = new Peer(peerOptions());
    this.peer = peer;
    // Every way this attempt can end lands here once: retry if we were playing, else say why and stop.
    const fail = (why: string): void => {
      if (this.peer !== peer) return;
      const tries = this.coop.retries - this.retriesLeft;
      // A blip that may still be ours to fix: try the cheap rescue first, then redial either way.
      if (this.inGame) attemptIceRestart(this.host);
      this.endGuest();
      if (this.inGame && this.retriesLeft-- > 0) {
        const wait = rejoinDelay(tries);
        this.status = { role: 'guest', code, peers: 1, message: `${why} Rejoining in ${Math.round(wait / 1000)} s…` };
        this.timer = setTimeout(() => this.dial(code, name, h), wait);
        return;
      }
      this.status = { role: this.inGame ? 'guest' : 'solo', code, peers: 0, message: this.inGame ? `${why} Reload and join again: your character waits for you.` : why };
    };
    this.failNow = fail;
    this.timer = setTimeout(() => fail('Your friend did not answer in time. Check the code, and that their game is hosting, then try again.'), this.coop.joinWait * 1000);
    peer.on('error', (err) => fail(netProblem(err.type)));
    peer.on('open', () => {
      const onData = (data: unknown): void => {
        // Everything but the welcome (which carries the save) comes packed by packFast.
        const raw = data instanceof Uint8Array || data instanceof ArrayBuffer ? unpackFast(data) : data;
        if (!isHostMessage(raw)) return;
        // Anything from the host means both roads are alive in the direction that matters.
        this.heardAt = performance.now();
        if (raw.t === 'welcome') {
          if (this.timer) clearTimeout(this.timer);
          this.timer = null;
          this.welcomed = this.inGame = true;
          this.retriesLeft = this.coop.retries;
          this.status.message = 'joined';
          this.status.peers = 1;
          h.welcome(raw.playerId, raw.save instanceof Uint8Array ? raw.save : new Uint8Array(raw.save as ArrayBuffer));
          return;
        }
        // Nothing from before the host's world arrives belongs to the world on screen.
        if (!this.welcomed) return;
        if (raw.t === 'snap') h.snapshot(raw.snap);
        else if (raw.t === 'shared') h.shared(raw.log);
        else h.events(raw.events);
      };
      const conn = peer.connect(PREFIX + code, { reliable: true });
      this.host = conn;
      conn.on('open', () => {
        this.status.message = 'found your friend, fetching their world…';
        const hello: GuestMessage = { t: 'hello', name, id: friendId() };
        void conn.send(hello);
        // Timers keep running (slowly) in a background tab, unlike drawing: the host knows we are still here.
        this.pinger = setInterval(() => {
          if (!conn.open) return;
          const ping: GuestMessage = { t: 'ping' };
          void conn.send(ping);
        }, PING_MS);
        // The other way round: a host that has gone quiet is chased up before PeerJS gives up on the link. The fast
        // road may die while the sure one still looks open, and then a guest sits frozen with no update at all.
        this.heardAt = performance.now();
        this.watcher = setInterval(() => {
          if (!this.welcomed || performance.now() - this.heardAt < HOST_SILENT_MS) return;
          this.failNow?.('Lost touch with the host.');
        }, WATCH_MS);
        // The fast road, opened once the sure one is up.
        const fast = peer.connect(PREFIX + code, { reliable: false, label: 'fast', serialization: 'raw' });
        this.hostFast = fast;
        fast.on('data', onData);
        fast.on('close', () => {
          if (this.hostFast === fast) this.hostFast = null;
        });
      });
      conn.on('data', onData);
      conn.on('close', () => fail(this.welcomed ? 'Lost touch with the host.' : 'Could not link up with your friend.'));
    });
  }

  /** Guest: let go of the host link, its timers and its peer. */
  private endGuest(): void {
    if (this.pinger) clearInterval(this.pinger);
    if (this.watcher) clearInterval(this.watcher);
    if (this.timer) clearTimeout(this.timer);
    this.pinger = this.watcher = this.timer = null;
    this.failNow = null;
    const peer = this.peer;
    this.peer = this.host = this.hostFast = null;
    peer?.destroy();
  }

  get localPeerId(): string | null {
    return this.peer?.id ?? null;
  }

  /** Guest: ask the host to run a debug cheat for us. */
  sendCheat(cheat: string, value: CheatValue): boolean {
    if (!this.host?.open) return false;
    const msg: GuestMessage = { t: 'cheat', cheat, value };
    void this.host.send(msg);
    return true;
  }

  /** Guest: presses go by the sure road, plain movement by the fast one (a lost one is replaced 50 ms later). */
  sendInput(input: InputSnapshot): void {
    if (!this.host?.open) return;
    const msg: GuestMessage = { t: 'input', input };
    if (!inputHasPress(input) && this.hostFast?.open) void this.hostFast.send(packFast(msg));
    else void this.host.send(msg);
  }
}
