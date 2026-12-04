// Co-op transport over PeerJS: the host's gates and friends, a guest's link to its host, two roads per friend
import Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import type { CheatValue, Command, HostMessage, InputSnapshot, NetStatus, SimEvent, SimState } from '../types';
import { SharedLogTracker, SnapSender, cleanCheatValue, cleanFriendId, cleanInput, isGuestMessage, packFast, snapshotFor, unpackFast } from './messages';
import { GuestLink } from './guest';
import { PREFIX, makeCode, netProblem, peerOptions } from './peerSetup';
import type { CoopTimes, GuestHandlers } from './types';
import { Staleness } from '../util/staleness';

export type { CoopTimes, GuestHandlers } from './types';

const SNAP_EVERY = 2;
/**
 * How much unsent data one road may be carrying before the host stops feeding it snapshots (bytes). PeerJS pushes
 * past its own 8 MiB cap into an unbounded queue, so a slow link would otherwise bank seconds of stale snapshots
 * and turn into latency creep. An update is a whole picture or the changes since one, so skipping costs a moment.
 */
const BACKLOG_MAX = 256 * 1024;

/** True when this road is so far behind that another update would only make it worse. */
function backedUp(conn: DataConnection | null): boolean {
  const dc = conn?.dataChannel;
  return !!dc && dc.bufferedAmount > BACKLOG_MAX;
}

/** How far around each friend things are sent to them (metres). Things are drawn up to 160 m away. */
const INTEREST = 220;

interface Guest {
  /** The sure road: ordered and reliable. Joining, presses, events, the shared record. */
  sure: DataConnection;
  /** The fast road: unordered and may drop messages. Movement and snapshots, so one late packet never holds the rest up. Packed by `packFast`. */
  fast: DataConnection | null;
  playerId: string;
  /** When this friend's game was last heard from, measured against `coop.timeout`. */
  heard: Staleness;
  /** Turns this friend's snapshots into keyframes and deltas (see SnapSender). */
  snaps: SnapSender;
  /** Set when the friend says it lost the thread: the next update is a whole picture. */
  resync: boolean;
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
  private tickCount = 0;
  private shared = new SharedLogTracker();
  /** Host: tile changes gathered between snapshots; only the latest state of each tile is sent. */
  private tiles = new Map<string, SimEvent>();
  private enqueueLeave: (playerId: string) => void = () => {};
  coop: CoopTimes = { timeout: 20, loadGrace: 60, joinWait: 30, retries: 8 };
  /** Guest: the link to our host (null while hosting or solo). */
  private guest: GuestLink | null = null;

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
        const raw = conn.label === 'fast' ? unpackGuest(data) : data;
        if (!isGuestMessage(raw)) return;
        const g = this.guests.get(conn.peer);
        if (g) g.heard.touch(performance.now());
        if (raw.t === 'ping') return;
        if (raw.t === 'hello') {
          if (g || conn.label === 'fast') return;
          // A friend's lasting id, unless someone connected already uses it (then this connection's own id).
          const wanted = cleanFriendId(raw.id);
          const taken = [...this.guests.values()].some((o) => o.playerId === wanted);
          const playerId = wanted && !taken ? wanted : conn.peer;
          const fast = this.earlyFast.get(conn.peer) ?? null;
          this.earlyFast.delete(conn.peer);
          const seen = new Staleness(this.coop.timeout * 1000);
          // A newly joined friend gets the load grace on top before their silence starts to count.
          seen.touch(performance.now() + this.coop.loadGrace * 1000);
          this.guests.set(conn.peer, { sure: conn, fast, playerId, heard: seen, snaps: new SnapSender(), resync: false });
          this.status.peers = this.guests.size;
          enqueue({ type: 'join', playerId, name: raw.name.slice(0, 16) || 'Friend' });
          // Save is taken after the join command is queued; the guest's player appears in the next snapshot.
          const msg: HostMessage = { t: 'welcome', playerId, save: makeSave() };
          void conn.send(msg);
          return;
        }
        if (!g) return;
        if (raw.t === 'resync') g.resync = true;
        else if (raw.t === 'cheat') cheat({ type: 'cheat', playerId: g.playerId, cheat: raw.cheat, value: cleanCheatValue(raw.value) ?? null });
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
    for (const [key, g] of this.guests) if (g.heard.stale(now)) this.drop(key, g);
  }

  /** Host: after each tick, send what happened. */
  broadcast(state: SimState, events: SimEvent[]): void {
    // A guest owns its link's traffic; only a host broadcasts.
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
      // A road carrying a backlog does not get another update on top: PeerJS would queue it behind everything
      // else. Skipping one costs only that moment — the next update is built from what this friend was last
      // sent, so nothing is lost by the gap. A friend who asked for a whole picture waits for exactly that.
      const road = g.fast?.open ? g.fast : g.sure.open ? g.sure : null;
      if (!road || backedUp(road)) continue;
      const wire = g.snaps.wire(snapshotFor(state, g.playerId, INTEREST), g.resync);
      g.resync = false;
      void road.send(packFast({ t: 'wire', wire } as HostMessage));
    }
    const log = this.shared.next(state);
    if (log) {
      const m = packFast({ t: 'shared', log });
      for (const g of this.guests.values()) if (g.sure.open) void g.sure.send(m);
    }
  }

  /** Become a guest of a friend's world. The menu stays up until their world arrives; `status` says how it goes. */
  join(code: string, name: string, h: GuestHandlers): void {
    this.guest ??= new GuestLink(this);
    this.guest.join(code, name, h);
  }

  get localPeerId(): string | null {
    return this.status.role === 'guest' ? (this.guest?.localPeerId ?? null) : (this.peer?.id ?? null);
  }

  /** Guest: ask the host to run a debug cheat for us. */
  sendCheat(cheat: string, value: CheatValue): boolean {
    return this.guest?.sendCheat(cheat, value) ?? false;
  }

  /** Guest: presses go by the sure road, plain movement by the fast one (a lost one is replaced 50 ms later). */
  sendInput(input: InputSnapshot): void {
    if (this.guest) this.guest.sendInput(input);
  }
}

/** A guest's packed message (the fast road), unpacked; anything else is checked like any message. */
function unpackGuest(data: unknown): unknown {
  if (data instanceof Uint8Array || data instanceof ArrayBuffer) return unpackFast(data);
  return data;
}
