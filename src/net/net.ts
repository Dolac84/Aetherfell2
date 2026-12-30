// Co-op transport over PeerJS: the host's gates and friends, two roads per friend (a guest's link: guest.ts)
import type { CheatValue, Command, HostMessage, InputSnapshot, Making, NetStatus, SimEvent, SimState } from '../types';
import { cleanCheatValue, cleanFriendId, cleanInput, isGuestMessage, unpackFast } from './messages';
import { FriendFeed } from './feed';
import { type Guest, HostPost, SNAP_EVERY } from './hostPost';
import { BUILD, buildProblem } from './build';
import { PREFIX, friendId, makeCode, netProblem } from './peerSetup';
import { type Meeting, type Road, type Station, peerMeeting } from './roads';
import { GuestLink, LINK_WAIT_MS, PING_MS, type CoopTimes, type GuestHandlers } from './guest';
import { type HostDoor, sendElsewhere } from './hostDoor';

export type { HostDoor } from './hostDoor';
export type { CoopTimes, GuestHandlers } from './guest';

/** How many times a host tries its own code again while the meeting server still holds it from before (2 s apart). */
const HOLD_TRIES = 15;

/**
 * Peer-to-peer co-op. The host runs the one true simulation; guests send their input each tick and
 * receive a compressed copy of the world on joining, then a stream of entity snapshots and events.
 * Each friend has two roads on one link: a sure one and a fast one (see Guest). Solo play never touches the network.
 */
export class NetSession {
  status: NetStatus = { role: 'solo', code: null, peers: 0, message: '' };
  private peer: Station | null = null;
  /** Host: friends by connection id. */
  private guests = new Map<string, Guest>();
  private tickCount = 0;
  private readonly post = new HostPost();
  private enqueueLeave: (playerId: string) => void = () => {};
  private enqueue: (c: Command) => void = () => {};
  private makeSave: () => Uint8Array = () => new Uint8Array();
  private cheat: (c: Extract<Command, { type: 'cheat' }>) => void = () => {};
  private door: HostDoor = {};
  private opened = false;
  private onOpen: (() => void)[] = [];
  /** Host: our dials not open yet, each given up when the station it called is not there. */
  private dialing = new Set<() => void>();
  /** This game's lasting co-op id (peerSetup friendId; the checks set their own). */
  myId = friendId();
  coop: CoopTimes = { timeout: 20, loadGrace: 60, joinWait: 30, retries: 8 };
  /** Guest: the link to our host. */
  private readonly guest: GuestLink;

  /** `meeting`: how stations and roads are made (PeerJS in the game, in memory in the checks). */
  constructor(readonly meeting: Meeting = peerMeeting) {
    this.guest = new GuestLink(this, meeting);
  }

  /**
   * Become a host. Joining friends turn into commands for the sim via `enqueue`. A friend's cheat
   * request goes to `cheat`, which decides (host settings) whether to enqueue it. `door` (src/party): when the party is
   * split, which friends play here and which elsewhere, and which roads belong to the party layer.
   */
  startHost(enqueue: (c: Command) => void, makeSave: () => Uint8Array, cheat: (c: Extract<Command, { type: 'cheat' }>) => void = () => {}, door: HostDoor = {}, tries = 0): void {
    const code = door.code ?? makeCode();
    this.status = { role: 'host', code, peers: 0, message: 'opening the gates…' };
    const peer = this.meeting(door.station ?? PREFIX + code);
    this.peer = peer;
    this.door = door;
    this.enqueue = enqueue;
    this.makeSave = makeSave;
    this.cheat = cheat;
    this.enqueueLeave = (id) => enqueue({ type: 'leave', playerId: id });
    this.opened = false;
    peer.on('open', () => {
      this.opened = true;
      this.status.message = door.station ? 'linked to the party' : 'share the code with friends';
      const waiting = this.onOpen.splice(0);
      for (const fn of waiting) fn();
    });
    peer.on('error', (type) => {
      // Our own code still held from before (a reload): the meeting server lets it go shortly, so we try it again.
      if (type === 'unavailable-id' && door.code && !door.station && tries < HOLD_TRIES && !this.opened && this.peer === peer) {
        this.status.message = 'reopening your gates…';
        peer.destroy();
        setTimeout(() => {
          if (this.peer === peer) this.startHost(enqueue, makeSave, cheat, door, tries + 1);
        }, 2000);
        return;
      }
      this.status.message = netProblem(type);
      if (type === 'peer-unavailable') for (const give of [...this.dialing]) give();
    });
    // Losing the meeting server (a network blip, or a background tab missing heartbeats) keeps friends already
    // here, but new ones could no longer find us: keep reconnecting.
    peer.on('disconnected', () => {
      this.status.message = 'lost the meeting server, reconnecting…';
      setTimeout(() => {
        if (this.peer === peer && !peer.destroyed && peer.disconnected) peer.reconnect();
      }, 3000);
    });
    peer.on('connection', (road) => this.adopt(road));
  }

  /** Host: a road from our station to another (the party's save host), once the meeting server knows us. */
  /**
   * `failed`: the station called is not there, or the road did not open in time. A road to a missing station never
   * opens or closes by itself (PeerJS only says so on our own station), so without this a dial could wait forever.
   */
  dial(id: string, ready: (road: Road) => void, failed: () => void = () => {}): void {
    const peer = this.peer;
    if (!peer || peer.destroyed) return;
    const call = (): void => {
      const road = peer.connect(id);
      let ended = false;
      const give = (): void => {
        if (ended) return;
        end();
        road.close();
        failed();
      };
      const timer = setTimeout(give, LINK_WAIT_MS);
      const end = (): void => {
        ended = true;
        clearTimeout(timer);
        this.dialing.delete(give);
      };
      this.dialing.add(give);
      road.on('open', end);
      road.on('close', end);
      ready(road);
    };
    if (this.opened) call();
    else this.onOpen.push(() => {
      if (this.peer === peer && !peer.destroyed) call();
    });
  }

  /** Host: take in a road to a friend (from our station, or carried for them by the party's save host). */
  adopt(conn: Road): void {
    // Roads handed to the party layer (a runner's link, or one we carry elsewhere): nothing more of them is ours.
    let gone = false;
    const hear = (data: unknown): void => {
      if (gone) return;
      const raw = data instanceof Uint8Array || data instanceof ArrayBuffer ? unpackFast(data) : data;
      if (!isGuestMessage(raw)) {
        // A greeting we cannot read is answered, or the friend would wait on a silent door.
        if ((raw as { t?: unknown } | null)?.t === 'hello' && !this.guests.has(conn.peer)) conn.send({ t: 'refuse', build: BUILD } satisfies HostMessage);
        return;
      }
      const g = this.guests.get(conn.peer);
      if (!g && raw.t === 'party') {
        if (!this.door.party) return;
        gone = true;
        this.door.party(conn, raw.msg);
        return;
      }
      if (g) g.heard = performance.now();
      if (g && (raw.t === 'input' || raw.t === 'ping') && raw.ack !== undefined) g.feed.ack(raw.ack);
      if (raw.t === 'ping' || raw.t === 'party') return;
      if (raw.t === 'hello') {
        if (g) return;
        // Another build would drift out of step: say so at the door (then let go once the word has gone out).
        if (buildProblem(BUILD, raw.build)) {
          const no: HostMessage = { t: 'refuse', build: BUILD };
          conn.send(no);
          setTimeout(() => conn.close(), 2000);
          return;
        }
        // A friend's lasting id, unless someone connected already uses it (then this connection's own id).
        const wanted = cleanFriendId(raw.id);
        // Split party: a friend whose character is in a realm another friend runs plays there.
        const where = wanted && this.door.door ? this.door.door(wanted, raw.cannot) : 'in';
        if (where !== 'in') {
          gone = sendElsewhere(conn, where, wanted, raw, this.door);
          return;
        }
        // The same friend rejoining before its old link was let go: that old link has stopped pinging, so drop it
        // now rather than giving the friend a second character. (Two live tabs of one browser both ping, so stay apart.)
        for (const [k, o] of this.guests) if (o.playerId === wanted && performance.now() - o.heard > PING_MS * 2) this.drop(k, o);
        const taken = [...this.guests.values()].some((o) => o.playerId === wanted);
        const playerId = wanted && !taken ? wanted : conn.peer;
        this.guests.set(conn.peer, { road: conn, playerId, heard: performance.now() + this.coop.loadGrace * 1000, feed: new FriendFeed() });
        this.status.peers = this.guests.size;
        this.enqueue({ type: 'join', playerId, name: raw.name.slice(0, 16) || 'Friend', making: raw.making });
        // Save is taken after the join command is queued; the guest's player appears in the next snapshot.
        const msg: HostMessage = { t: 'welcome', playerId, save: this.makeSave(), build: BUILD };
        conn.send(msg);
        return;
      }
      if (!g) return;
      if (raw.t === 'cheat') this.cheat({ type: 'cheat', playerId: g.playerId, cheat: raw.cheat, value: cleanCheatValue(raw.value) ?? null });
      // Inputs the friend sent before (again, in case the fast road lost them): the queue plays each number once.
      else for (const i of [...(raw.earlier ?? []), raw.input]) this.enqueue({ type: 'input', playerId: g.playerId, input: cleanInput(i) });
    };
    conn.on('data', hear);
    const lost = (): void => {
      const g = this.guests.get(conn.peer);
      if (!g || g.road !== conn) return;
      this.drop(conn.peer, g);
    };
    conn.on('close', lost);
    conn.on('error', lost);
  }

  /** Host: party business for one friend playing here (src/party), by the sure road. */
  sendParty(playerId: string, msg: unknown): boolean {
    for (const g of this.guests.values()) {
      if (g.playerId !== playerId || !g.road.open) continue;
      const m: HostMessage = { t: 'party', msg };
      g.road.send(m);
      return true;
    }
    return false;
  }

  /**
   * Host: a friend playing here plays elsewhere from now on (`station`; `wait`, ms: knock there after that long). They
   * are let go without leaving (their character went with the party layer, src/party). False if they are not here.
   */
  sendOn(playerId: string, station: string, wait?: number): boolean {
    for (const [key, g] of this.guests) {
      if (g.playerId !== playerId) continue;
      this.guests.delete(key);
      this.status.peers = this.guests.size;
      const go: HostMessage = wait === undefined ? { t: 'go', station } : { t: 'go', station, wait };
      if (g.road.open) g.road.send(go);
      const road = g.road;
      setTimeout(() => road.close(), 2000);
      return true;
    }
    return false;
  }

  /** Host: the lasting ids of the friends playing here. */
  friendsHere(): string[] {
    return [...this.guests.values()].map((g) => g.playerId);
  }

  private drop(key: string, g: Guest): void {
    this.guests.delete(key);
    this.status.peers = this.guests.size;
    g.road.close();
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
      this.post.clear();
      return;
    }
    this.tickCount++;
    if (this.tickCount % 20 === 0) this.dropSilent();
    this.post.send(state, events, this.guests, this.tickCount % SNAP_EVERY === 0);
  }

  /** Stop playing together: a guest lets go of its host, a host closes its gates and lets every friend go. */
  leave(): void {
    this.guest.end();
    for (const g of this.guests.values()) g.road.close();
    this.guests.clear();
    this.peer?.destroy();
    this.peer = null;
    this.status = { role: 'solo', code: null, peers: 0, message: '' };
  }

  /** Become a guest of a friend's world. The menu stays up until their world arrives; `status` says how it goes. */
  join(code: string, name: string, h: GuestHandlers, making?: Making): void {
    this.guest.join(code, name, h, making);
  }

  get localPeerId(): string | null {
    return this.peer?.id ?? this.guest.peerId;
  }

  /** Guest: ask the host to run a debug cheat for us. */
  sendCheat(cheat: string, value: CheatValue): boolean {
    return this.guest.sendCheat(cheat, value);
  }

  /** Guest: send this tick's keys to the host. */
  sendInput(input: InputSnapshot): void {
    this.guest.sendInput(input);
  }
}
