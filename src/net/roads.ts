// What co-op needs of the network, and the PeerJS way of giving it: a station that is found by its id, and roads between two
import Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import { BACKLOG, peerOptions } from './peerSetup';

/**
 * One link to another game: a sure road (ordered, reliable: joining, presses, events, the shared record) and, once open,
 * a fast one on the same link (unordered, a lost message stays lost: movement and updates). Data from both comes to the
 * same `data` listeners. Hosts and guests only ever use this, so the checks can give them roads made in memory.
 */
export interface Road {
  /** The other end's station id. */
  readonly peer: string;
  readonly open: boolean;
  /** By the sure road: a plain message or packed bytes. */
  send(msg: unknown): void;
  /** By the fast road, if it is open and not backed up; false when it was not sent (then use the sure road or skip). */
  sendFast(bytes: Uint8Array): boolean;
  /** The fast road is open and not backed up. */
  readonly fastReady: boolean;
  /** Nothing waits on the sure road (a new update would only queue behind the last). */
  hasRoom(): boolean;
  close(): void;
  on(event: 'open' | 'close', fn: () => void): void;
  on(event: 'data', fn: (data: unknown) => void): void;
  on(event: 'error', fn: (err: unknown) => void): void;
}

/** This game's place on the meeting server: others find it by `id`. */
export interface Station {
  readonly id: string | null;
  readonly destroyed: boolean;
  readonly disconnected: boolean;
  on(event: 'open', fn: (id: string) => void): void;
  on(event: 'error', fn: (type: string) => void): void;
  on(event: 'disconnected', fn: () => void): void;
  on(event: 'connection', fn: (road: Road) => void): void;
  connect(id: string): Road;
  reconnect(): void;
  destroy(): void;
}

/** Opens a station: with an id to be found by (a host), or null for any (a guest). */
export type Meeting = (id: string | null) => Station;

/** The fast road's channel number. Both ends open it on the sure road's own link, so it needs no handshake of its own. */
const FAST_ID = 512;

/**
 * A message as it can travel: fields that are not set are left out. PeerJS would bring them back as null, which the other
 * end's checks rightly refuse (that once kept every friend out). Every road's `send` goes through here.
 */
export function sendable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map((x) => sendable(x) ?? null);
  if (typeof v !== 'object' || v === null || Object.getPrototypeOf(v) !== Object.prototype) return v;
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, sendable(x)]));
}

/**
 * PeerJS's road. The fast road is a channel of our own on the same link: PeerJS's own "unreliable" option still resends
 * forever, which is what let delays grow without end.
 */
class PeerRoad implements Road {
  private fast: RTCDataChannel | null = null;
  private readonly heard: ((data: unknown) => void)[] = [];

  constructor(private readonly conn: DataConnection) {
    conn.on('data', (d) => this.hear(d));
    conn.on('open', () => {
      try {
        const ch = conn.peerConnection.createDataChannel('fast', { negotiated: true, id: FAST_ID, ordered: false, maxRetransmits: 0 });
        ch.binaryType = 'arraybuffer';
        ch.onmessage = (ev: MessageEvent<unknown>) => this.hear(ev.data);
        this.fast = ch;
      } catch {
        this.fast = null;
      }
    });
  }

  private hear(d: unknown): void {
    for (const fn of this.heard) fn(d);
  }

  get peer(): string {
    return this.conn.peer;
  }

  get open(): boolean {
    return this.conn.open;
  }

  send(msg: unknown): void {
    void this.conn.send(sendable(msg));
  }

  get fastReady(): boolean {
    return this.fast?.readyState === 'open' && this.fast.bufferedAmount <= BACKLOG;
  }

  sendFast(bytes: Uint8Array): boolean {
    if (!this.fastReady || !this.fast) return false;
    this.fast.send(bytes as Uint8Array<ArrayBuffer>);
    return true;
  }

  hasRoom(): boolean {
    return this.conn.open && ((this.conn as { bufferSize?: number }).bufferSize ?? 0) === 0 && (this.conn.dataChannel?.bufferedAmount ?? 0) <= BACKLOG;
  }

  close(): void {
    try {
      this.fast?.close();
      this.conn.close();
    } catch {
      // already closed
    }
  }

  on(event: 'open' | 'close' | 'data' | 'error', fn: (x?: unknown) => void): void {
    if (event === 'data') this.heard.push(fn);
    else this.conn.on(event, fn);
  }
}

class PeerStation implements Station {
  constructor(private readonly p: Peer) {}

  get id(): string | null {
    return this.p.id ?? null;
  }

  get destroyed(): boolean {
    return this.p.destroyed;
  }

  get disconnected(): boolean {
    return this.p.disconnected;
  }

  on(event: 'open' | 'error' | 'disconnected' | 'connection', fn: (arg: never) => void): void {
    if (event === 'connection') this.p.on('connection', (c) => (fn as (r: Road) => void)(new PeerRoad(c)));
    else if (event === 'error') this.p.on('error', (err) => (fn as (t: string) => void)(err.type));
    else if (event === 'open') this.p.on('open', fn as (id: string) => void);
    else this.p.on('disconnected', fn as () => void);
  }

  connect(id: string): Road {
    return new PeerRoad(this.p.connect(id, { reliable: true }));
  }

  reconnect(): void {
    this.p.reconnect();
  }

  destroy(): void {
    this.p.destroy();
  }
}

/** The meeting server the game uses: the free PeerJS cloud, or `?peer=host:port` (peerOptions). */
export const peerMeeting: Meeting = (id) => new PeerStation(id === null ? new Peer(peerOptions()) : new Peer(id, peerOptions()));
