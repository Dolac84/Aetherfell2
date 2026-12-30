// Roads made in memory for the checks: whole co-op sessions in one process, with delay, a lossy fast road, blocked pairs and bytes counted
import { type Packable, type Unpackable, pack, unpack } from 'peerjs-js-binarypack';
import { type Meeting, type Road, type Station, sendable } from '../src/net/roads';

type Fn = (arg: never) => void;

/** Rough bytes on the wire for one message: packed bytes as they are, anything else as its JSON (bytes inside counted once). */
export function wireBytes(v: unknown): number {
  if (v instanceof Uint8Array) return v.byteLength;
  if (v instanceof ArrayBuffer) return v.byteLength;
  let extra = 0;
  const text = JSON.stringify(v, (_k, x: unknown) => {
    if (x instanceof Uint8Array) {
      extra += x.byteLength;
      return 0;
    }
    return x;
  });
  return (text?.length ?? 0) + extra;
}

/** Bytes and messages one way between two stations. */
export interface Flow {
  sure: number;
  fast: number;
  messages: number;
}

class Listeners {
  private readonly map = new Map<string, Fn[]>();
  on(event: string, fn: Fn): void {
    const list = this.map.get(event) ?? [];
    list.push(fn);
    this.map.set(event, list);
  }
  emit(event: string, arg?: unknown): void {
    for (const fn of [...(this.map.get(event) ?? [])]) (fn as (a: unknown) => void)(arg);
  }
}

class MemRoad implements Road {
  open = false;
  other: MemRoad | null = null;
  /** When the last message on the sure road to this end arrives. */
  lastSure = 0;
  private readonly ears = new Listeners();

  constructor(
    private readonly net: MemoryNet,
    readonly from: MemStation,
    readonly peer: string,
  ) {}

  on(event: string, fn: Fn): void {
    this.ears.on(event, fn);
  }
  emit(event: string, arg?: unknown): void {
    this.ears.emit(event, arg);
  }

  send(msg: unknown): void {
    if (!this.open || !this.other) return;
    // As PeerJS sends it: whatever its packing changes (or loses) on the way is changed here too.
    this.net.carry(this, this.other, unpack<Unpackable>(pack(sendable(msg) as Packable) as ArrayBuffer), false);
  }

  sendFast(bytes: Uint8Array): boolean {
    if (!this.fastReady || !this.other) return false;
    this.net.carry(this, this.other, bytes, true);
    return true;
  }

  get fastReady(): boolean {
    return this.open && this.net.fastRoads;
  }

  hasRoom(): boolean {
    return this.open;
  }

  close(): void {
    if (!this.open && !this.other) return;
    const other = this.other;
    this.shut();
    if (other) this.net.later(() => other.shut());
  }

  /** This end is closed: say so once. */
  shut(): void {
    const was = this.open || this.other !== null;
    this.open = false;
    this.other = null;
    this.from.roads.delete(this);
    if (was) this.emit('close');
  }
}

class MemStation implements Station {
  destroyed = false;
  disconnected = false;
  readonly roads = new Set<MemRoad>();
  private readonly ears = new Listeners();

  constructor(
    private readonly net: MemoryNet,
    readonly id: string,
  ) {}

  on(event: string, fn: Fn): void {
    this.ears.on(event, fn);
  }
  emit(event: string, arg?: unknown): void {
    this.ears.emit(event, arg);
  }

  connect(id: string): Road {
    const road = new MemRoad(this.net, this, id);
    this.roads.add(road);
    this.net.later(() => this.net.link(this, road, id));
    return road;
  }

  reconnect(): void {
    if (this.destroyed) return;
    this.disconnected = false;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const r of [...this.roads]) r.close();
    this.net.forget(this);
  }
}

/**
 * The meeting server and every link, in memory. Nothing moves until `advance()`: each call is one step of the clock,
 * and a message sent now arrives `delay` steps later (the sure road in order; the fast one may lose it).
 */
export class MemoryNet {
  /** Steps a message takes. */
  delay = 1;
  /** Share of fast-road messages lost (0..1). */
  fastLoss = 0;
  /** Up to this many steps more a message may take, each its own (the fast road then also reorders; the sure one keeps its order). */
  jitter = 0;
  /** Fast roads open at all (false: as if the second channel never came up). */
  fastRoads = true;
  private step = 0;
  private seed = 12345;
  private readonly stations = new Map<string, MemStation>();
  private readonly waiting: { at: number; fn: () => void }[] = [];
  private readonly blocked = new Set<string>();
  private readonly refused = new Map<string, Set<string>>();
  private readonly flows = new Map<string, Flow>();
  private named = 0;

  readonly meeting: Meeting = (id) => {
    const st = new MemStation(this, id ?? `anon-${++this.named}`);
    this.later(() => {
      if (st.destroyed) return;
      if (this.stations.has(st.id)) st.emit('error', 'unavailable-id');
      else {
        this.stations.set(st.id, st);
        st.emit('open', st.id);
      }
    });
    return st;
  };

  /** Two stations cannot reach each other (as two strict NATs): their links never open. */
  block(a: string, b: string): void {
    this.blocked.add(`${a}|${b}`).add(`${b}|${a}`);
  }

  /** No new station can link to `to` (behind a strict NAT), but those in `except` can. */
  refuse(to: string, except: string[] = []): void {
    this.refused.set(to, new Set(except));
  }

  /** One step of the clock: everything due arrives. */
  advance(steps = 1): void {
    for (let s = 0; s < steps; s++) {
      this.step++;
      // What arrives may send more (it waits for a later step).
      const due = this.waiting.filter((w) => w.at <= this.step);
      if (!due.length) continue;
      const keep = this.waiting.filter((w) => w.at > this.step);
      this.waiting.length = 0;
      this.waiting.push(...keep);
      for (const w of due) w.fn();
    }
  }

  /** Bytes (both roads) that came into the station `id` from anyone, and went out of it to anyone. */
  traffic(id: string): { down: number; up: number } {
    let down = 0;
    let up = 0;
    for (const [key, f] of this.flows) {
      const [from, to] = key.split('>');
      if (to === id) down += f.sure + f.fast;
      if (from === id) up += f.sure + f.fast;
    }
    return { down, up };
  }

  /** Bytes and messages sent from station `from` to station `to` so far. */
  flow(from: string, to: string): Flow {
    return { ...(this.flows.get(`${from}>${to}`) ?? { sure: 0, fast: 0, messages: 0 }) };
  }

  station(id: string): Station | undefined {
    return this.stations.get(id);
  }

  later(fn: () => void): void {
    this.waiting.push({ at: this.step + this.delay, fn });
  }

  /** When a message sent now arrives: on the sure road never before the one ahead of it, and a lost one is sent again a round trip later. */
  private arrival(to: MemRoad, fast: boolean): number {
    let at = this.step + this.delay + (this.jitter > 0 ? Math.floor(this.random() * (this.jitter + 1)) : 0);
    if (fast) return at;
    if (this.jitter > 0 && this.random() < this.fastLoss) at += this.delay * 2;
    to.lastSure = at = Math.max(at, to.lastSure);
    return at;
  }

  forget(st: MemStation): void {
    if (this.stations.get(st.id) === st) this.stations.delete(st.id);
  }

  link(from: MemStation, road: MemRoad, id: string): void {
    if (from.destroyed || !from.roads.has(road)) return;
    const to = this.stations.get(id);
    if (!to) {
      from.emit('error', 'peer-unavailable');
      return;
    }
    const only = this.refused.get(id);
    if (this.blocked.has(`${from.id}|${id}`) || (only && !only.has(from.id))) {
      // As a link through two strict NATs: it never opens, and in the end says so.
      from.roads.delete(road);
      road.emit('close');
      return;
    }
    const back = new MemRoad(this, to, from.id);
    road.other = back;
    back.other = road;
    to.roads.add(back);
    to.emit('connection', back);
    this.later(() => {
      if (road.other !== back) return;
      road.open = back.open = true;
      back.emit('open');
      road.emit('open');
    });
  }

  carry(from: MemRoad, to: MemRoad, msg: unknown, fast: boolean): void {
    const key = `${from.from.id}>${to.from.id}`;
    const f = this.flows.get(key) ?? { sure: 0, fast: 0, messages: 0 };
    const n = wireBytes(msg);
    if (fast) f.fast += n;
    else f.sure += n;
    f.messages++;
    this.flows.set(key, f);
    if (fast && this.random() < this.fastLoss) return;
    const copy = structuredClone(msg);
    this.waiting.push({
      at: this.arrival(to, fast),
      fn: () => {
        if (to.open && to.other === from) to.emit('data', copy);
      },
    });
  }

  private random(): number {
    this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff;
    return this.seed / 0x7fffffff;
  }
}
