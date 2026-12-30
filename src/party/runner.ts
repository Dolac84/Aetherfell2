// A realm a friend of the party runs, as the save host's desk keeps it: its copy gathering, and the shared record posted to it
import type { Departure, RealmId, SimState } from '../types';
import type { Road } from '../net/roads';
import type { RealmCopy } from '../sim/persistence/realmMirror';
import { type SharedDesk, recordOf } from '../sim/shared';
import { sendParty } from './carried';
import type { RealmRest, RestPace } from './partyRest';
import { type PartyMsg, asBytes } from './partyMessages';

/** The shared record goes to runners at most this often (ticks) when it changed, and this often anyway (the clock). */
const RECORD_TICKS = 10;
const RECORD_ANYWAY = 100;

/**
 * A runner we lost touch with: after this long without its party road (ms) its realm goes on from our copy, with the
 * friends whose characters are in it (the first to knock runs it). A road that goes quiet this long counts as lost.
 */
export const LOST_MS = 8000;
export const QUIET_MS = 20_000;

/** One realm a friend of the party runs, or is to run (it waits for whichever of its friends knocks first). */
export interface Runner {
  realm: RealmId;
  /** Who runs it ('' until one of its friends comes to the door and takes it on). */
  player: string;
  turn: number;
  station: string;
  road: Road | null;
  /** The realm as it was handed out (the last word on it until copies come). */
  start: Uint8Array;
  /** The order to run it, not yet in the runner's hands (they get it when they knock). */
  order: Extract<PartyMsg, { k: 'run' }> | null;
  /** Travellers on their way in before the runner linked back (sent as `arrive` once it does). */
  queued: Departure[];
  copy: RealmCopy;
  /** Copy pieces gathering: copy number and the pieces so far. */
  gathering: { n: number; pieces: (Uint8Array | null)[]; got: number } | null;
  /** Journal lines this runner has had from us on its current road. */
  journalSent: number;
  /** Friends whose characters are there. */
  friends: string[];
  /** Friends sent in since the runner last said who is there (it does not know of them yet). */
  incoming: Set<string>;
  /** We asked for the realm back, or let the runner go: its friends wait until it lands somewhere. */
  leaving: boolean;
  /** Its travellers' sleep as it last said, and what we told it of the others' (null: nothing yet on this road). */
  rest: RealmRest | null;
  pace: RestPace;
  /** When we last heard from it on its party road, and when that road went (null: it has one, or never had). */
  heard: number;
  lostAt: number | null;
}

/** One piece of a runner's copy of its realm came: the whole copy once every piece is in, else null. */
export function gatherPiece(r: Runner, m: Extract<PartyMsg, { k: 'copy' }>): Uint8Array | null {
  if (!r.gathering || r.gathering.n !== m.n || r.gathering.pieces.length !== m.of) r.gathering = { n: m.n, pieces: new Array<Uint8Array | null>(m.of).fill(null), got: 0 };
  const g = r.gathering;
  if (g.pieces[m.i] === null) g.got++;
  g.pieces[m.i] = asBytes(m.bytes);
  if (g.got < g.pieces.length) return null;
  r.gathering = null;
  const all = new Uint8Array(g.pieces.reduce((n, p) => n + (p?.length ?? 0), 0));
  let at = 0;
  for (const p of g.pieces) {
    if (!p) continue;
    all.set(p, at);
    at += p.length;
  }
  return all;
}

/** Posts the master shared record (journal, quests, sides, the clock) to every runner when it changed, or now and then anyway. */
export class RecordPost {
  private mark = '';
  private sentAt = -1e9;

  constructor(private readonly shared: SharedDesk) {}

  /** News came in: post on the next tick. */
  soon(): void {
    this.sentAt = -1e9;
  }

  tick(state: SimState, runners: Iterable<Runner>): void {
    const mark = recordMark(state);
    const due = state.tick - this.sentAt;
    if (due < RECORD_TICKS || (mark === this.mark && due < RECORD_ANYWAY)) return;
    this.mark = mark;
    this.sentAt = state.tick;
    for (const r of runners) this.send(r, state);
  }

  send(r: Runner, state: SimState): void {
    if (!r.road) return;
    const record = recordOf(state);
    const from = Math.min(r.journalSent, record.journal.length);
    record.journal = record.journal.slice(from);
    r.journalSent = from + record.journal.length;
    sendParty(r.road, { k: 'record', record, journalFrom: from, seen: this.shared.seen(r.station), weather: state.weather });
  }
}

/** A cheap mark of the shared record: it differs whenever anything in it changed. */
function recordMark(state: SimState): string {
  return `${state.journal.length}|${JSON.stringify(state.quests)}|${JSON.stringify(state.factions)}|${state.homes?.length ?? 0}`;
}
