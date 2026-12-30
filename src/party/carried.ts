// A friend's link carried by the party's save host when the friend cannot reach a realm's runner itself (both sides of it)
import type { Road } from '../net/roads';
import type { PartyMsg } from './partyMessages';

type Ear = (arg: never) => void;

/** Sends party business on a party road. */
export function sendParty(road: Road, msg: PartyMsg): void {
  if (road.open) road.send({ t: 'party', msg });
}

/**
 * The runner's end: looks to its host session like any friend's road, but everything goes by the party road to the
 * save host, which passes it on. It has no fast road (all of it goes the sure way), so it costs the save host's line:
 * only for friends who cannot link up directly.
 */
export class CarriedRoad implements Road {
  open = true;
  private readonly ears = new Map<string, Ear[]>();

  constructor(
    readonly peer: string,
    private readonly party: Road,
  ) {}

  send(msg: unknown): void {
    if (this.open) sendParty(this.party, { k: 'via', id: this.peer, data: msg });
  }

  sendFast(): boolean {
    return false;
  }

  get fastReady(): boolean {
    return false;
  }

  hasRoom(): boolean {
    return this.open && this.party.hasRoom();
  }

  close(): void {
    if (!this.open) return;
    sendParty(this.party, { k: 'via', id: this.peer, gone: true });
    this.shut();
  }

  on(event: string, fn: Ear): void {
    const list = this.ears.get(event) ?? [];
    list.push(fn);
    this.ears.set(event, list);
  }

  /** What the save host passed on from the friend. */
  hear(data: unknown): void {
    if (this.open) for (const fn of this.ears.get('data') ?? []) (fn as (d: unknown) => void)(data);
  }

  /** The friend's end (or the party road) closed. */
  shut(): void {
    if (!this.open) return;
    this.open = false;
    for (const fn of this.ears.get('close') ?? []) (fn as () => void)();
  }
}
