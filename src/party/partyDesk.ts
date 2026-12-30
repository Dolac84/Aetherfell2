// The save host's desk for a split party: who runs which realm, their party roads, the shared record, copies, and links it carries
import type { Departure, RealmId, SimState } from '../types';
import type { HostDoor, NetSession } from '../net';
import { PREFIX, makeCode } from '../net/peerSetup';
import type { Road } from '../net/roads';
import { packStashed, zipPack } from '../sim/persistence/realmPack';
import { RealmCopy, openCopy } from '../sim/persistence/realmMirror';
import { SharedDesk, grantIds, recordOf } from '../sim/shared';
import { LOST_MS, QUIET_MS, RecordPost, type Runner, gatherPiece } from './runner';
import { sendParty } from './carried';
import { type PartyMsg, SOON, asBytes, isPartyMessage, realmStation } from './partyMessages';
import { RestPace, type RealmRest, awakeIn } from './partyRest';
import { PartyTravel } from './partyTravel';
import { type HomeGame, wholeWorld } from './wholeWorld';

export type { HomeGame } from './wholeWorld';
export { LOST_MS, type Runner } from './runner';

/**
 * Lives beside the save host's own host session. The party's code is the door for everyone: a friend whose character
 * is in a realm another friend runs is sent on there, or carried there through us when they cannot link up. Runners
 * report here on party roads; the master shared record, ids and the clock go back out from here. Travel between the
 * realms (who takes a realm on, realms coming home) is partyTravel.ts.
 */
export class PartyDesk {
  readonly runners = new Map<RealmId, Runner>();
  private readonly shared = new SharedDesk();
  /** Friends' roads we carry to runners, by the road's peer. */
  private readonly carried = new Map<string, { road: Road; runner: Runner }>();
  private readonly turns = new Map<RealmId, number>();
  private readonly post = new RecordPost(this.shared);
  readonly travel: PartyTravel;
  /** Our own realm's fast steps of sleep. */
  readonly pace = new RestPace();

  constructor(
    readonly session: NetSession,
    readonly home: HomeGame,
  ) {
    this.travel = new PartyTravel(this);
  }

  state(): SimState {
    return this.home.sim().state;
  }

  /** The party's door (our own station): where friends are told to knock again. */
  get gate(): string {
    return PREFIX + (this.session.status.code ?? '');
  }

  /** What the save host's session needs to know about the party (net.ts HostDoor). */
  door(): HostDoor {
    const state = this.state();
    state.partyCode ??= makeCode();
    return {
      code: state.partyCode,
      door: (friend, cannot) => this.where(friend, cannot),
      hold: (road, friend) => this.hold(road, friend),
      party: (road, first) => this.partyRoad(road, first),
      relay: (road, to, hello) => this.carry(road, to, hello),
    };
  }

  /** Who runs a realm now (null: nobody; the save host keeps it, or it waits for one of its friends). */
  runnerOf(realm: RealmId): { player: string; turn: number; station: string; linked: boolean } | null {
    const r = this.runners.get(realm);
    return r?.player ? { player: r.player, turn: r.turn, station: r.station, linked: r.road !== null } : null;
  }

  /** The save host's copy of a realm a friend runs. */
  copyOf(realm: RealmId): RealmCopy | null {
    return this.runners.get(realm)?.copy ?? null;
  }

  /** The whole party's world to save: ours, with every realm a friend runs (or is to run) as last heard of. */
  wholeWorld(): SimState {
    return wholeWorld(this.state(), [...this.runners.values()], this.travel.waiting());
  }

  /**
   * From now on `player` runs `realm` (or, `player` '', the first of `friends` to come to the door), starting from `pack`
   * (realmPack.ts), at a new turn. A player playing here as a guest gets the order at once; anyone else when they knock.
   * Returns the station it will run at.
   */
  assign(realm: RealmId, player: string, pack: Uint8Array, friends: string[] = [player], queued: Departure[] = []): string | null {
    const code = this.session.status.code;
    if (!code) return null;
    const was = this.runners.get(realm);
    const turn = Math.max(was?.turn ?? 0, this.turns.get(realm) ?? 0) + 1;
    this.turns.set(realm, turn);
    if (was?.road) {
      sendParty(was.road, { k: 'off', realm, turn: was.turn });
      const road = was.road;
      setTimeout(() => road.close(), 2000);
    }
    const station = realmStation(code, realm, turn);
    const r: Runner = { realm, player: '', turn, station, road: null, start: pack, order: null, queued, copy: new RealmCopy(realm), gathering: null, journalSent: 0, friends: [...new Set(friends.filter((f) => f))], incoming: new Set(), leaving: false, rest: null, pace: new RestPace(), heard: 0, lostAt: null };
    this.runners.set(realm, r);
    if (player) this.claim(r, player);
    return station;
  }

  /** `player` takes the realm on: the order goes to them now if they play here, else when they knock. */
  private claim(r: Runner, player: string): void {
    const state = this.state();
    r.player = player;
    if (!r.friends.includes(player)) r.friends.push(player);
    r.order = { k: 'run', realm: r.realm, turn: r.turn, station: r.station, player, pack: r.start, grant: grantIds(state), record: recordOf(state), weather: state.weather, arrive: r.queued.splice(0) };
    if (this.session.sendParty(player, r.order)) this.delivered(r);
  }

  /** The order is in the runner's hands: from now it should link back to us (else, in time, it is lost). */
  private delivered(r: Runner): void {
    r.order = null;
    r.lostAt = performance.now();
  }

  /** A realm nobody runs any more is let go of here (it came back, or the runner is let go). */
  drop(r: Runner): void {
    if (this.runners.get(r.realm) === r) this.runners.delete(r.realm);
    r.leaving = true;
    const road = r.road;
    r.road = null;
    if (road) setTimeout(() => road.close(), 2000);
  }

  /** Where a friend arriving at our door plays (net.ts HostDoor.door). */
  private where(friend: string, cannot: string | undefined): 'in' | 'hold' | { go: string; wait?: number } | { relay: string } {
    const wait = { go: this.gate, wait: SOON };
    const at = this.travel.locate(friend);
    if (at === 'wait') return wait;
    if (at === 'home' || at === null) return 'in';
    const r = at;
    if (r.player === friend && !r.order && !r.road && !r.leaving) {
      // The runner itself knocks with no road to us: its game started over, and the realm goes on from our copy.
      this.travel.lost(r);
      const now = this.travel.locate(friend);
      if (now === null || now === 'home') return 'in';
      if (now === 'wait') return wait;
      if (!now.player && !now.leaving) this.claim(now, friend);
      return now.order ? 'hold' : wait;
    }
    if (r.player === friend) return r.order ? 'hold' : wait;
    if (!r.player && !r.leaving) {
      this.claim(r, friend);
      return r.order ? 'hold' : wait;
    }
    if (r.leaving || !r.road) return wait;
    if (cannot === r.station) return { relay: r.station };
    return { go: r.station };
  }

  /** A friend to run a realm, held at the door: their order goes on this road (then it is let go). */
  private hold(road: Road, friend: string): void {
    const r = [...this.runners.values()].find((x) => x.player === friend && x.order);
    const order = r?.order;
    if (!r || !order) {
      road.close();
      return;
    }
    road.send({ t: 'party', msg: order });
    this.delivered(r);
    setTimeout(() => road.close(), 3000);
  }

  /** A road that opened with party business: a runner's, if it names a realm and turn it runs now. */
  private partyRoad(road: Road, first: unknown): void {
    if (!isPartyMessage(first) || first.k !== 'hello') {
      road.close();
      return;
    }
    const r = this.runners.get(first.realm) ?? this.takeBack(first);
    if (!r || r.turn !== first.turn || r.player !== first.player || r.leaving) {
      sendParty(road, { k: 'off', realm: first.realm, turn: first.turn });
      // Travellers who left as we let it go: if they are nowhere else, they go on from here.
      road.on('data', (d) => {
        const raw = d as { t?: unknown; msg?: unknown };
        const m = raw?.t === 'party' && isPartyMessage(raw.msg) ? raw.msg : null;
        if (m?.k === 'cross' && m.realm === first.realm && m.turn === first.turn) this.travel.strayed(m.dep);
      });
      setTimeout(() => road.close(), 2000);
      return;
    }
    r.road?.close();
    r.road = road;
    r.heard = performance.now();
    r.lostAt = null;
    r.gathering = null;
    r.journalSent = 0;
    r.rest = null;
    r.pace.again();
    road.on('data', (d) => {
      if (r.road === road) this.hear(r, d);
    });
    const lost = (): void => {
      if (r.road !== road) return;
      r.road = null;
      r.lostAt = performance.now();
      for (const [id, c] of this.carried) if (c.runner === r) {
        this.carried.delete(id);
        c.road.close();
      }
    };
    road.on('close', lost);
    road.on('error', lost);
    this.post.send(r, this.state());
    for (const dep of r.queued.splice(0)) sendParty(road, { k: 'arrive', dep });
    this.travel.linked(r);
  }

  /**
   * A runner of a realm we hold no record of, saying hello: after we came back (a reload, from our save) it played on,
   * and its realm as it stands is newer than ours. We take it back as it runs, at its turn, if we never handed that
   * realm out since and do not play in it ourselves.
   */
  private takeBack(hello: Extract<PartyMsg, { k: 'hello' }>): Runner | null {
    const state = this.state();
    const code = this.session.status.code;
    if (!code || this.turns.has(hello.realm) || hello.realm === state.realm || !state.stash[hello.realm]) return null;
    if (this.travel.waiting().some((d) => d.ticket.to === hello.realm)) return null;
    const packed = packStashed(state, hello.realm);
    if (!packed) return null;
    const pack = zipPack(packed);
    this.turns.set(hello.realm, hello.turn);
    const station = realmStation(code, hello.realm, hello.turn);
    if (hello.from !== undefined) this.shared.resume(station, hello.from);
    const r: Runner = { realm: hello.realm, player: hello.player, turn: hello.turn, station, road: null, start: pack, order: null, queued: [], copy: new RealmCopy(hello.realm), gathering: null, journalSent: 0, friends: [hello.player], incoming: new Set(), leaving: false, rest: null, pace: new RestPace(), heard: 0, lostAt: null };
    this.runners.set(hello.realm, r);
    return r;
  }

  private hear(r: Runner, data: unknown): void {
    r.heard = performance.now();
    const raw = data as { t?: unknown; msg?: unknown };
    if (raw?.t !== 'party' || !isPartyMessage(raw.msg)) return;
    const m = raw.msg;
    if (m.k === 'via') {
      const c = this.carried.get(m.id);
      if (!c || c.runner !== r) return;
      if (m.gone) {
        this.carried.delete(m.id);
        c.road.close();
      } else if (m.data !== undefined && c.road.open) c.road.send(m.data);
      return;
    }
    if (!('realm' in m) || m.realm !== r.realm || m.turn !== r.turn) return;
    if (m.k === 'news') {
      if (this.shared.hear(this.state(), r.station, m.news)) this.post.soon();
    } else if (m.k === 'here') {
      for (const f of m.friends) r.incoming.delete(f);
      r.friends = [...new Set([...m.friends, ...r.incoming])];
    } else if (m.k === 'rest') r.rest = { awake: m.awake, ran: m.ran };
    else if (m.k === 'low' && r.road) sendParty(r.road, { k: 'grant', grant: grantIds(this.state()) });
    else if (m.k === 'copy') this.piece(r, m);
    else if (m.k === 'cross') this.travel.crossed(r, m.dep, m.pack ? asBytes(m.pack) : null);
    else if (m.k === 'given') this.travel.given(r, asBytes(m.pack));
  }

  /** A piece of a runner's copy; the whole copy, once all are in, is opened off the main thread and kept. */
  private piece(r: Runner, m: Extract<PartyMsg, { k: 'copy' }>): void {
    const all = gatherPiece(r, m);
    if (!all) return;
    const turn = r.turn;
    openCopy(all, (news) => {
      if (this.runners.get(r.realm) !== r || r.turn !== turn) return;
      const heard = news ? r.copy.hear(news) : 'out of step';
      if (heard === 'out of step' && r.road) sendParty(r.road, { k: 'again' });
    });
  }

  /** A friend's road for a runner they cannot reach: we carry it on the runner's party road. */
  private carry(road: Road, to: string, hello: unknown): void {
    const r = [...this.runners.values()].find((x) => x.station === to);
    const party = r?.road;
    if (!r || !party) {
      road.close();
      return;
    }
    const id = road.peer;
    this.carried.get(id)?.road.close();
    this.carried.set(id, { road, runner: r });
    sendParty(party, { k: 'via', id, open: true, data: hello });
    road.on('data', (d) => {
      if (this.carried.get(id)?.road === road && r.road) sendParty(r.road, { k: 'via', id, data: d });
    });
    road.on('close', () => {
      if (this.carried.get(id)?.road !== road) return;
      this.carried.delete(id);
      if (r.road) sendParty(r.road, { k: 'via', id, gone: true });
    });
  }

  /** What the realms friends run said of their sleep; one we wait to hear from counts as up. */
  restElsewhere(but?: Runner): RealmRest[] {
    return [...this.runners.values()].filter((r) => r !== but && r.player).map((r) => (r.road && r.rest) || { awake: ['a friend'], ran: this.pace.ran });
  }

  /** Each runner hears who is up in the other realms, and how far the slowest has slept. */
  private tellRest(): void {
    const ours = { awake: awakeIn(this.state()), ran: this.pace.ran };
    for (const r of this.runners.values()) {
      if (!r.road) continue;
      const all = [ours, ...this.restElsewhere(r)];
      const nap = { awake: all.flatMap((x) => x.awake).slice(0, 64), ran: Math.min(...all.map((x) => x.ran)) };
      if (r.pace.news(nap)) sendParty(r.road, { k: 'nap', ...nap });
    }
  }

  /** Once a tick on the save host, after its own step: travel, then the shared record and the clock when due. */
  tick(): void {
    this.travel.tick();
    if (!this.runners.size) return;
    const now = performance.now();
    for (const r of [...this.runners.values()]) {
      if (!r.player || r.order || r.leaving) continue;
      if (r.road && now - r.heard > QUIET_MS) r.road.close();
      else if (!r.road && r.lostAt !== null && now - r.lostAt > LOST_MS) this.travel.lost(r);
    }
    this.post.tick(this.state(), this.runners.values());
    this.tellRest();
  }
}
