// A split party's door on a host (src/party): which friends play here, and sending the rest on, held or carried
import type { GuestMessage, HostMessage } from '../types';
import type { Road } from './roads';

/** How a host fits a split party (src/party): all optional; a plain host needs none. */
export interface HostDoor {
  /** The party's code (default: a new one). */
  code?: string;
  /** Our id on the meeting server (default: the party's code, for the save host; a runner's realm gate has its own). */
  station?: string;
  /**
   * Where a friend arriving with this lasting id plays: here, at another station of the party (`wait`: knock again there
   * after this long, ms, even if it is this one), through us to it, or held for the party layer (`hold`, below).
   */
  door?(friendId: string, cannot: string | undefined): 'in' | 'hold' | { go: string; wait?: number } | { relay: string };
  /** A friend's road the party layer keeps (they are to run a realm for the party): nothing more of it is ours. */
  hold?(road: Road, friendId: string): void;
  /** A road that opened with a party message (a realm's runner): from now on it belongs to the party layer. */
  party?(road: Road, first: unknown): void;
  /** A friend's road for us to carry to another station (`hello`: what they said at our door). */
  relay?(road: Road, to: string, hello: Extract<GuestMessage, { t: 'hello' }>): void;
}

/** A friend who plays elsewhere: sent on, held for the party layer, or carried. True when the road is no longer ours. */
export function sendElsewhere(conn: Road, where: Exclude<ReturnType<NonNullable<HostDoor['door']>>, 'in'>, wanted: string | null, raw: Extract<GuestMessage, { t: 'hello' }>, door: HostDoor): boolean {
  if (where === 'hold') {
    if (door.hold && wanted) door.hold(conn, wanted);
    else conn.close();
    return true;
  }
  if ('go' in where) {
    const go: HostMessage = where.wait === undefined ? { t: 'go', station: where.go } : { t: 'go', station: where.go, wait: where.wait };
    conn.send(go);
    setTimeout(() => conn.close(), 2000);
    return false;
  }
  door.relay?.(conn, where.relay, raw);
  return true;
}
