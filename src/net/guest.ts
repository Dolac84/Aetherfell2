// A guest's link to its host: dial, two roads, keys sent, and rejoining by itself when the host goes quiet
import type { CheatValue, EntitySnapshot, GuestMessage, InputSnapshot, Making, NetStatus, SharedLog, SimEvent } from '../types';
import { hasPress } from '../types';
import { isHostMessage, packFast, unpackFast } from './messages';
import { GuestFeed } from './guestFeed';
import { BUILD, buildProblem } from './build';
import { PREFIX, netProblem } from './peerSetup';
import type { Meeting, Road, Station } from './roads';

/** A guest says "still here" this often (ms), even while its tab is in the background. */
export const PING_MS = 2000;
/** How often the guest checks for a silent host (ms). */
const WATCH_MS = 1000;
/** How long a link to another station may take to open before it is given up (a gate: the save host carries it instead). */
export const LINK_WAIT_MS = 8000;
/** Sent on (`go`) this many times in a row without being let in: the party cannot settle where we play, so stop. */
const MOST_HOPS = 40;

/** Co-op timings (seconds) and tries, set from `rules.coop`. */
export interface CoopTimes {
  /** A friend (or host) whose game sends nothing for this long is given up on. */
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
  /** An update came and is about to be built (it may put our live copies of things back where the host has them). */
  beforeSnapshot?(): void;
  snapshot(snap: EntitySnapshot): void;
  events(events: SimEvent[]): void;
  /** The party's journal, quests, places and faction feelings changed. */
  shared(log: SharedLog): void;
  /** The party's own business (src/party), from the host we play with. */
  party?(msg: unknown): void;
}

/** What the link needs from the session that owns it. */
export interface GuestOwner {
  status: NetStatus;
  coop: CoopTimes;
  /** This game's lasting co-op id. */
  myId: string;
}

/**
 * One guest's link to its host. A host that goes silent for `coop.timeout` (the same patience the host has with its
 * guests) is redialled, waiting 1, 2, 4… up to 16 s between tries, `coop.retries` times.
 */
export class GuestLink {
  private peer: Station | null = null;
  private making: Making | undefined;
  private host: Road | null = null;
  /** Our last few inputs, sent again with each new one (see sendInput). */
  private recent: InputSnapshot[] = [];
  private pinger: ReturnType<typeof setInterval> | null = null;
  private watcher: ReturnType<typeof setInterval> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private gateTimer: ReturnType<typeof setTimeout> | null = null;
  /** The host's world has arrived at least once (so a lost link is worth rejoining). */
  private inGame = false;
  private welcomed = false;
  /** Rebuilds the world from the host's updates (each carries only changes). */
  private readonly feed = new GuestFeed();
  private playerId = '';
  private tries = 0;
  /** Times we were sent on since we last played. */
  private hops = 0;
  /** When the host was last heard from, and when the watchdog last ran (ms, performance.now). */
  private heard = 0;
  private watched = 0;

  constructor(
    private readonly owner: GuestOwner,
    private readonly meeting: Meeting,
  ) {}

  get peerId(): string | null {
    return this.peer?.id ?? null;
  }

  join(code: string, name: string, h: GuestHandlers, making?: Making): void {
    this.end();
    this.inGame = false;
    this.tries = 0;
    this.hops = 0;
    this.making = making;
    this.dial(code, name, h, PREFIX + code);
  }

  /** Let go of the host link, its timers and its peer. */
  end(): void {
    if (this.pinger) clearInterval(this.pinger);
    if (this.watcher) clearInterval(this.watcher);
    if (this.timer) clearTimeout(this.timer);
    if (this.gateTimer) clearTimeout(this.gateTimer);
    this.pinger = this.watcher = this.timer = this.gateTimer = null;
    // Let go of them before closing: a road that says "closed" at once must not read as this link failing.
    const peer = this.peer;
    const host = this.host;
    this.peer = this.host = null;
    this.recent = [];
    host?.close();
    peer?.destroy();
  }

  sendCheat(cheat: string, value: CheatValue): boolean {
    if (!this.host?.open) return false;
    const msg: GuestMessage = { t: 'cheat', cheat, value };
    this.host.send(msg);
    return true;
  }

  /**
   * Every input goes by the fast road, which may lose a message: each carries the three before it again, so the host
   * still plays every step we foresaw unless four in a row are lost. One that presses something goes by the sure road
   * too: whichever comes first is played, in its place among the steps (the sure road alone can hold a press back).
   */
  sendInput(input: InputSnapshot): void {
    if (!this.host?.open) return;
    const earlier = this.recent.slice();
    this.recent.push(input);
    if (this.recent.length > 3) this.recent.shift();
    const ack = this.feed.newest;
    if (this.host.sendFast(packFast({ t: 'input', input, earlier, ack })) && !hasPress(input)) return;
    const msg: GuestMessage = { t: 'input', input, ack };
    this.host.send(msg);
  }

  /**
   * One try at playing with the party of `code`, at `target` (its save host's station, or the realm gate the host sent
   * us to). `cannot`: a gate we could not reach, so the host carries our link there itself.
   */
  private dial(code: string, name: string, h: GuestHandlers, target: string, cannot?: string): void {
    const coop = this.owner.coop;
    this.owner.status = { role: 'guest', code, peers: 0, message: 'finding your friend…' };
    this.welcomed = false;
    const peer = this.meeting(null);
    this.peer = peer;
    // Every way this attempt can end lands here once: retry if we were playing, else say why and stop.
    const fail = (why: string): void => {
      if (this.peer !== peer) return;
      this.end();
      // A realm gate we were sent to and never reached: ask the save host to carry our link there.
      if (target !== PREFIX + code && !this.welcomed && cannot === undefined) {
        this.dial(code, name, h, PREFIX + code, target);
        return;
      }
      if (this.inGame && this.tries < coop.retries) {
        const wait = Math.min(16000, 1000 * 2 ** this.tries++);
        this.owner.status = { role: 'guest', code, peers: 1, message: `${why} Rejoining in ${wait / 1000} s…` };
        // Always back through the save host's door: it knows who runs our realm now.
        this.timer = setTimeout(() => this.dial(code, name, h, PREFIX + code), wait);
        return;
      }
      this.owner.status = { role: this.inGame ? 'guest' : 'solo', code, peers: 0, message: this.inGame ? `${why} Reload and join again: your character waits for you.` : why };
    };
    this.timer = setTimeout(() => fail(this.host?.open ? 'Reached your friend\'s game, but it never sent its world. Both reload, get the newest play.html, then try again.' : this.host ? netProblem('negotiation-failed') : netProblem('network')), coop.joinWait * 1000);
    peer.on('error', (type) => fail(netProblem(type)));
    // A realm gate that cannot be reached (both behind strict NATs) may never say so: don't wait the whole join time.
    if (target !== PREFIX + code) {
      this.gateTimer = setTimeout(() => {
        if (this.peer === peer && !this.host?.open) fail('Could not link up with your friend.');
      }, LINK_WAIT_MS);
    }
    peer.on('open', () => this.open(code, name, h, peer, fail, target, cannot));
  }

  /** The sure road, then the fast one, once our own peer is known to the meeting server. */
  private open(code: string, name: string, h: GuestHandlers, peer: Station, fail: (why: string) => void, target: string, cannot: string | undefined): void {
    const onData = (data: unknown): void => {
      // Everything but the welcome (which carries the save) comes packed by packFast.
      const raw = data instanceof Uint8Array || data instanceof ArrayBuffer ? unpackFast(data) : data;
      if (!isHostMessage(raw)) return;
      this.heard = performance.now();
      // Another build: stop with the reason (rejoining would only be turned away again).
      const other = raw.t === 'refuse' ? buildProblem(BUILD, raw.build) : raw.t === 'welcome' ? buildProblem(BUILD, raw.build) : null;
      if (other || raw.t === 'refuse') {
        this.inGame = false;
        fail(other ?? 'Your friend\'s game turned this one away.');
        return;
      }
      // Our character is in a realm another friend runs: play there (back through the save host if that fails).
      if (raw.t === 'go') {
        if (this.peer !== peer || (raw.station === target && raw.wait === undefined)) return;
        this.end();
        if (++this.hops > MOST_HOPS) {
          this.inGame = false;
          this.owner.status = { role: 'solo', code, peers: 0, message: 'Your party is moving between realms and could not find a place for you. Try joining again.' };
          return;
        }
        const station = raw.station;
        if (raw.wait === undefined) this.dial(code, name, h, station);
        else this.timer = setTimeout(() => this.dial(code, name, h, station), raw.wait);
        return;
      }
      // The party's own business may come before any world: we are to run a realm for it (src/party).
      if (raw.t === 'party') {
        h.party?.(raw.msg);
        return;
      }
      if (raw.t === 'welcome') {
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        this.welcomed = this.inGame = true;
        this.tries = 0;
        this.hops = 0;
        this.playerId = raw.playerId;
        this.feed.reset();
        this.owner.status.message = 'joined';
        this.owner.status.peers = 1;
        h.welcome(raw.playerId, raw.save instanceof Uint8Array ? raw.save : new Uint8Array(raw.save as ArrayBuffer));
        return;
      }
      // Nothing from before the host's world arrives belongs to the world on screen.
      if (!this.welcomed) return;
      // A message that passed the checks yet still breaks on the way in is let go, not left to stop the game.
      try {
        if (raw.t === 'snap') {
          h.beforeSnapshot?.();
          const snap = this.feed.take(raw.snap, this.playerId);
          if (snap) h.snapshot(snap);
        } else if (raw.t === 'shared') h.shared(raw.log);
        else h.events(raw.events);
      } catch (err) {
        console.warn('dropped a message from the host that would not apply', err);
      }
    };
    const conn = peer.connect(target);
    this.host = conn;
    conn.on('open', () => {
      this.owner.status.message = 'found your friend, fetching their world…';
      const hello: GuestMessage = { t: 'hello', name, id: this.owner.myId, making: this.making, build: BUILD, cannot };
      conn.send(hello);
      // Timers keep running (slowly) in a background tab, unlike drawing: the host knows we are still here.
      this.pinger = setInterval(() => {
        if (!conn.open) return;
        const ping: GuestMessage = { t: 'ping', ack: this.feed.newest };
        conn.send(ping);
      }, PING_MS);
      this.heard = this.watched = performance.now();
      this.watcher = setInterval(() => this.watch(fail), WATCH_MS);
    });
    conn.on('data', onData);
    conn.on('close', () => fail(this.welcomed ? 'Lost touch with the host.' : netProblem('negotiation-failed')));
  }

  /**
   * A link can die without PeerJS ever saying "close": rejoin once the host has been silent for `coop.timeout`.
   * Our own stalls do not count: if this check itself was held up (our game busy building a city), whatever the host
   * sent meanwhile is still queued unread, so the silence is measured afresh from now.
   */
  private watch(fail: (why: string) => void): void {
    const now = performance.now();
    if (now - this.watched > WATCH_MS * 3) this.heard = now;
    this.watched = now;
    if (this.welcomed && now - this.heard > this.owner.coop.timeout * 1000) fail('Lost touch with the host.');
  }
}
