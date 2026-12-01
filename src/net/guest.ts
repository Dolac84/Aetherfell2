// A guest's link to its host: dial, two roads, the keys it sends, and the watchdog that reconnects when the link dies
import Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import type { GuestMessage, InputSnapshot, NetStatus } from '../types';
import { SnapReceiver, cleanWire, inputHasPress, isHostMessage, packFast, unpackFast } from './messages';
import type { SnapWire } from '../types';
import { PREFIX, friendId, netProblem, peerOptions } from './peerSetup';
import type { CoopTimes, GuestHandlers } from './types';

/** A guest says "still here" this often (ms), even while its tab is in the background. */
const PING_MS = 2000;
/**
 * A guest that hears nothing from its host for this long (ms) rejoins by itself. The host snapshots 10 times a
 * second, so silence for six seconds means the fast road has died even though PeerJS has not said "close" yet
 * (it only closes on a real ICE failure, and a dead road can sit in silence well past that). Rejoining early is
 * cheaper than sitting frozen until `conn.on('close')` eventually fires, or never does.
 */
const HOST_SILENT_MS = 6000;
/** How long the guest waits for a snapshot update before asking for a whole picture (ms). */
const STALE_MS = 2000;
/** How often the guest checks that silence (ms). */
const WATCH_MS = 1000;
/** How often a lost delta may ask for a whole picture (ms). */
const RESYNC_MS = 1000;

/**
 * How long a guest waits to redial after failing (ms): doubles from 1 s to a 16 s cap, Â±25% jitter so
 * two friends (or two attempts) never retry in lockstep. A coast-to-coast link drops for a few seconds at
 * a time, so the budget must outlast a bad window instead of burning three quick tries inside it.
 */
function rejoinDelay(tries: number): number {
  return Math.round(Math.min(16000, 1000 * 2 ** tries) * (0.75 + Math.random() * 0.5));
}

/**
 * Best-effort ICE restart on a link that has gone `disconnected`. `RTCPeerConnection.restartIce` exists in modern
 * browsers, but it only completes if the signalling layer carries the new offer/answer â€” and this PeerJS build
 * (1.5.5) negotiates SDP exactly once: `_negotiator.startConnection` is the only place an offer is made and there is
 * no `negotiationneeded` handling, so a restart here produces candidates nobody sends. The attempt costs nothing and
 * is right for a PeerJS that does renegotiate; the actual recovery is a clean new `Peer`, which is what `fail` does.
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

/** What a guest link needs from the session that owns it. */
export interface GuestSession {
  status: NetStatus;
  coop: CoopTimes;
}

/**
 * One guest's link to one host. Dials, opens the sure road then the fast one, sends keys and presses, and watches
 * for a host that has gone quiet so it can rejoin instead of sitting frozen.
 */
export class GuestLink {
  private peer: Peer | null = null;
  private host: DataConnection | null = null;
  private hostFast: DataConnection | null = null;
  private pinger: ReturnType<typeof setInterval> | null = null;
  private watcher: ReturnType<typeof setInterval> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** The host's world has arrived at least once (so a lost link is worth rejoining). */
  private inGame = false;
  private welcomed = false;
  private retriesLeft = 0;
  /** When the host was last heard from (any message, either road). */
  private heardAt = 0;
  /** When a snapshot update last arrived (either road). */
  private lastWireAt = 0;
  /** When a whole picture was last asked for, so a run of lost deltas asks once. */
  private askedAt = -1e9;
  /** The current attempt's fail(), so the watchdog can end that exact attempt. */
  private failNow: ((why: string) => void) | null = null;
  /** Rebuilds keyframes and deltas into the picture the game adopts. */
  private readonly receiver = new SnapReceiver();
  /** Scratch out-param for SnapReceiver.read (avoids a wrapper object per update). */
  private readonly wireIn = { snap: null as GuestHandlers extends never ? never : Parameters<GuestHandlers['snapshot']>[0] | null };

  constructor(private readonly session: GuestSession) {}

  get localPeerId(): string | null {
    return this.peer?.id ?? null;
  }

  /** Join a friend's world. The menu stays up until their world arrives; `status` says how it goes. */
  join(code: string, name: string, h: GuestHandlers): void {
    this.end();
    this.inGame = false;
    this.retriesLeft = this.session.coop.retries;
    this.receiver.reset();
    this.dial(code, name, h);
  }

  /** Let go of the host link, its timers and its peer. */
  end(): void {
    if (this.pinger) clearInterval(this.pinger);
    if (this.watcher) clearInterval(this.watcher);
    if (this.timer) clearTimeout(this.timer);
    this.pinger = this.watcher = this.timer = null;
    this.failNow = null;
    const peer = this.peer;
    this.peer = this.host = this.hostFast = null;
    peer?.destroy();
  }

  /** Ask the host to run a debug cheat for us. */
  sendCheat(cheat: string, value: string | number | null): boolean {
    if (!this.host?.open) return false;
    const msg: GuestMessage = { t: 'cheat', cheat, value };
    void this.host.send(msg);
    return true;
  }

  /** Presses go by the sure road, plain movement by the fast one (a lost one is replaced 50 ms later). */
  sendInput(input: InputSnapshot): void {
    if (!this.host?.open) return;
    const msg: GuestMessage = { t: 'input', input };
    if (!inputHasPress(input) && this.hostFast?.open) void this.hostFast.send(packFast(msg));
    else void this.host.send(msg);
  }

  private dial(code: string, name: string, h: GuestHandlers): void {
    const coop = this.session.coop;
    this.session.status = { role: 'guest', code, peers: 0, message: 'finding your friendâ€¦' };
    this.welcomed = false;
    const peer = new Peer(peerOptions());
    this.peer = peer;
    // Every way this attempt can end lands here once: retry if we were playing, else say why and stop.
    const fail = (why: string): void => {
      if (this.peer !== peer) return;
      const tries = coop.retries - this.retriesLeft;
      // A blip that may still be ours to fix: try the cheap rescue first, then redial either way.
      if (this.inGame) attemptIceRestart(this.host);
      this.end();
      if (this.inGame && this.retriesLeft-- > 0) {
        const wait = rejoinDelay(tries);
        this.session.status = { role: 'guest', code, peers: 1, message: `${why} Rejoining in ${Math.round(wait / 1000)} sâ€¦` };
        this.timer = setTimeout(() => this.dial(code, name, h), wait);
        return;
      }
      const was = this.inGame;
      this.session.status = { role: was ? 'guest' : 'solo', code, peers: 0, message: was ? `${why} Reload and join again: your character waits for you.` : why };
    };
    this.failNow = fail;
    this.timer = setTimeout(() => fail('Your friend did not answer in time. Check the code, and that their game is hosting, then try again.'), coop.joinWait * 1000);
    peer.on('error', (err) => fail(netProblem(err.type)));
    peer.on('open', () => this.open(code, name, h, peer, fail));
  }

  /** The sure road, then the fast one, once our own peer is known to the meeting server. */
  private open(code: string, name: string, h: GuestHandlers, peer: Peer, fail: (why: string) => void): void {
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
        this.retriesLeft = this.session.coop.retries;
        this.session.status.message = 'joined';
        this.session.status.peers = 1;
        h.welcome(raw.playerId, raw.save instanceof Uint8Array ? raw.save : new Uint8Array(raw.save as ArrayBuffer));
        return;
      }
      // Nothing from before the host's world arrives belongs to the world on screen.
      if (!this.welcomed) return;
      if (raw.t === 'snap') h.snapshot(raw.snap);
      else if (raw.t === 'shared') h.shared(raw.log);
      else if (raw.t === 'wire') {
        const wire = cleanWire(raw.wire);
        if (wire) this.onWire(h, wire);
      } else h.events(raw.events);
    };
    const conn = peer.connect(PREFIX + code, { reliable: true });
    this.host = conn;
    conn.on('open', () => {
      this.session.status.message = 'found your friend, fetching their worldâ€¦';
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
      this.lastWireAt = performance.now();
      this.watcher = setInterval(() => this.watch(conn), WATCH_MS);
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
  }

  /** One watchdog tick: ask for a whole picture if the stream has stalled, rejoin if the host has gone silent. */
  private watch(conn: DataConnection): void {
    const now = performance.now();
    // The sure road can chatter (events, the shared record) while the fast road has died, so silence on the
    // snapshot stream is tracked on its own: a guest that has stopped receiving pictures asks for a whole one
    // over the sure road rather than waiting on PeerJS to notice a road it thinks is fine.
    if (this.welcomed && now - this.lastWireAt > STALE_MS) {
      this.lastWireAt = now;
      this.askedAt = now;
      if (conn.open) void conn.send({ t: 'resync' } as GuestMessage);
    }
    if (!this.welcomed || now - this.heardAt < HOST_SILENT_MS) return;
    this.failNow?.('Lost touch with the host.');
  }

  /**
   * One keyframe or delta from the fast road. A delta that does not fit the picture we hold (a packet lost, or one
   * that arrived out of order and never will) is dropped and a whole picture is asked for, which is what turns a
   * lost packet into a moment's pause instead of a frozen world.
   */
  private onWire(h: GuestHandlers, wire: SnapWire): void {
    this.lastWireAt = performance.now();
    const result = this.receiver.read(wire, this.wireIn);
    if (result === 'ok' && this.wireIn.snap) {
      h.snapshot(this.wireIn.snap);
      this.wireIn.snap = null;
      return;
    }
    if (result !== 'lost') return;
    // A lost packet or a gap in the stream: drop what we hold and ask for a whole picture, at most once a second
    // (the host only answers on its next snapshot, so a flood of asks while we wait would be pointless).
    this.receiver.reset();
    this.wireIn.snap = null;
    const now = performance.now();
    if (now - this.askedAt < RESYNC_MS) return;
    this.askedAt = now;
    if (this.host?.open) void this.host.send({ t: 'resync' } as GuestMessage);
  }
}

