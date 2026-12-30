// A split party's travel between realms, at the save host: who takes a realm on, travellers sent where their realm runs, realms coming home
import type { Departure, RealmId } from '../types';
import { fallInto } from '../sim/fallThrough';
import type { Crossing } from '../sim/travel';
import { type RealmPack, packActive, packStashed, readRealmPack, zipPack } from '../sim/persistence/realmPack';
import { emptyRealm } from '../sim/world/realms';
import { sendParty } from './carried';
import type { PartyDesk } from './partyDesk';
import type { Runner } from './runner';

/** How long the save host waits for a friend to hand back their realm before taking it from its copy (ms). */
export const GIVE_WAIT_MS = 10_000;

/**
 * One rule for every crossing: travellers leave the realm they were in (whoever runs it hands them over, a Departure)
 * and go to whoever runs the realm they went to. A realm nobody runs is run by the first of them to come to the
 * party's door; one the save host's own player goes into comes to the save host (it always runs the realm it stands
 * in), and the realm it leaves goes on with the friends still in it. Everyone else comes back through the door, which
 * knows where they play now.
 */
export class PartyTravel {
  /** The save host on its way into a realm a friend runs: who and what goes in with it once the realm is handed over. */
  private coming: { realm: RealmId; runner: Runner; deps: Departure[]; friends: Set<string>; asked: number } | null = null;

  constructor(private readonly desk: PartyDesk) {}

  /** Travellers not yet set down anywhere (the save keeps them: wholeWorld.ts). */
  waiting(): Departure[] {
    return this.coming?.deps ?? [];
  }

  /** Asked by the save host's sim when a way is taken: the whole of it into a realm kept here swaps as ever. */
  readonly crossing: Crossing = (t, goers) => {
    const s = this.desk.state();
    const whole = goers.includes(this.desk.home.local) && Object.keys(s.players).every((p) => goers.includes(p));
    return whole && !this.desk.runners.has(t.to) && this.coming?.realm !== t.to ? 'swap' : 'out';
  };

  /** Travellers who left the save host's own realm (Simulation.takeDepartures), after its step. */
  departed(dep: Departure): void {
    const goers = Object.keys(dep.players);
    if (!goers.includes(this.desk.home.local)) {
      this.route(dep);
      this.sendOn(goers.filter((g) => !this.runsNow(g)));
      return;
    }
    const to = dep.ticket.to;
    const r = this.desk.runners.get(to);
    if (!r) {
      this.comeHome(to, [dep], null);
      return;
    }
    if (!r.player || r.order) {
      // Not taken on yet: we take it as it was handed out, with whoever was on the way in.
      this.desk.drop(r);
      this.comeHome(to, [...(r.order?.arrive ?? []), ...r.queued, dep], readRealmPack(r.start));
      return;
    }
    // A friend runs it: we ask for it back and play on here meanwhile (the others here do not wait for us).
    r.leaving = true;
    this.coming = { realm: to, runner: r, deps: [dep], friends: new Set(goers), asked: performance.now() };
    if (r.road) sendParty(r.road, { k: 'give', realm: to, turn: r.turn });
  }

  /** A runner linked back (party road open). */
  linked(r: Runner): void {
    if (this.coming?.runner === r && r.road) sendParty(r.road, { k: 'give', realm: r.realm, turn: r.turn });
  }

  /** A runner's travellers left its realm; with `pack`, the runner went too and the realm with them. */
  crossed(r: Runner, dep: Departure, pack: Uint8Array | null): void {
    const goers = new Set(Object.keys(dep.players));
    r.friends = r.friends.filter((f) => !goers.has(f));
    if (pack) {
      this.desk.drop(r);
      const c = this.coming;
      if (c?.runner === r) {
        // We asked for it back as it went: it is ours as it stands.
        this.coming = null;
        this.comeHome(c.realm, c.deps, readRealmPack(pack));
      } else this.desk.assign(r.realm, '', pack, r.friends);
    }
    this.route(dep);
  }

  /** The realm we asked a runner for (`give`). */
  given(r: Runner, pack: Uint8Array): void {
    const c = this.coming;
    if (c?.runner !== r) return;
    this.coming = null;
    this.desk.drop(r);
    this.comeHome(c.realm, c.deps, readRealmPack(pack) ?? this.lastOf(r));
  }

  /** Once a tick: a runner that does not hand its realm back in time is let go, the realm taken from its copy. */
  tick(): void {
    const c = this.coming;
    if (!c || performance.now() - c.asked < GIVE_WAIT_MS) return;
    this.coming = null;
    const r = c.runner;
    if (r.road) sendParty(r.road, { k: 'off', realm: r.realm, turn: r.turn });
    this.desk.drop(r);
    this.comeHome(c.realm, c.deps, this.lastOf(r));
  }

  /**
   * We lost a runner (its game went, or its road stayed down): its realm goes on from our newest copy, with the friends
   * whose characters are in that copy, and the first of them to knock runs it. Travellers on their way in go with it.
   * (A runner we asked to hand its realm back is left to `tick`, which takes the realm here.)
   */
  lost(r: Runner): void {
    if (this.coming?.runner === r) return;
    const pack = this.lastOf(r);
    this.desk.drop(r);
    if (!pack) return;
    const there = [...Object.keys(pack.players), ...Object.keys(pack.absent)];
    const queued = [...(r.order?.arrive ?? []), ...r.queued];
    for (const d of queued) there.push(...Object.keys(d.players));
    this.desk.assign(r.realm, '', zipPack(pack), there, queued);
  }

  /**
   * Travellers a runner we had already let go says left its realm: if none of them is anywhere we know of (they left
   * after our last copy of it), they go on as they left; otherwise the realm's copy still holds them, and they stay.
   */
  strayed(dep: Departure): void {
    const goers = Object.keys(dep.players);
    if (goers.length && goers.every((g) => this.locate(g) === null)) this.route(dep);
  }

  /** The last word we have on a runner's realm: its newest copy, else as it was handed out. */
  private lastOf(r: Runner): RealmPack | null {
    const s = this.desk.state();
    const shared = { factions: s.factions, journal: s.journal, quests: s.quests, nextQuestId: s.nextQuestId, homes: s.homes ?? [] };
    return (r.copy.n > 0 ? r.copy.pack(shared) : null) ?? readRealmPack(r.start);
  }

  /**
   * Where a friend's character is now: a realm a friend runs (or is to run), here, 'wait' (on the move with the save
   * host), or null (not known: a new friend plays here). One waiting in a realm we keep set aside is to run it.
   */
  locate(friend: string): Runner | 'home' | 'wait' | null {
    if (this.coming?.friends.has(friend)) return 'wait';
    for (const r of this.desk.runners.values()) if (r.incoming.has(friend)) return r;
    const s = this.desk.state();
    if (s.players[friend] !== undefined) return 'home';
    for (const r of this.desk.runners.values()) if (r.friends.includes(friend)) return r;
    const a = s.absent[friend];
    const left = a ? (a.player?.leftIn ?? s.realm) : undefined;
    if (left === s.realm) return 'home';
    if (left !== undefined && s.stash[left] && !this.desk.runners.has(left)) {
      const p = packStashed(s, left);
      if (p) {
        this.desk.assign(left, '', zipPack(p), [friend, ...Object.keys(p.absent)]);
        return this.desk.runners.get(left) ?? null;
      }
    }
    // Set aside in a realm nobody keeps any more: they join beside us.
    return a ? 'home' : null;
  }

  /** Travellers go to whoever runs the realm they went to (a realm nobody runs: the first of them to knock). */
  private route(dep: Departure): void {
    const s = this.desk.state();
    const to = dep.ticket.to;
    const goers = Object.keys(dep.players);
    for (const r of this.desk.runners.values()) {
      r.friends = r.friends.filter((f) => !goers.includes(f));
      for (const g of goers) r.incoming.delete(g);
    }
    const c = this.coming;
    if (c?.realm === to) {
      c.deps.push(dep);
      for (const g of goers) c.friends.add(g);
      return;
    }
    if (to === s.realm) {
      this.desk.home.sim().arrive(dep);
      return;
    }
    const r = this.desk.runners.get(to);
    if (r && !r.leaving) {
      for (const g of goers) {
        r.incoming.add(g);
        if (!r.friends.includes(g)) r.friends.push(g);
      }
      if (r.road && !r.order) sendParty(r.road, { k: 'arrive', dep });
      else if (r.order) (r.order.arrive ??= []).push(dep);
      else r.queued.push(dep);
      return;
    }
    // Only things came (they fell through a hole): nobody is there to run it, so they wait in it as it is kept here.
    if (!goers.length && !r) {
      fallInto(s, dep);
      return;
    }
    if (!s.stash[to]) s.stash[to] = emptyRealm(s.tick);
    const p = packStashed(s, to);
    if (p) this.desk.assign(to, '', zipPack(p), [...goers, ...Object.keys(p.absent)], [dep]);
  }

  /**
   * Our own player went into `to` (with `deps`): we run it from now on, from `pack` (a friend ran it) or as we keep it.
   * The realm we leave goes on with the friends still in it (the first of them runs it), or is set aside here. Every
   * friend playing here comes in again through the door: their copy of the realm we now run is not ours.
   */
  private comeHome(to: RealmId, deps: Departure[], pack: RealmPack | null): void {
    const sim = this.desk.home.sim();
    const s = sim.state;
    const remaining = Object.keys(s.players);
    let next = '';
    if (remaining.length) {
      const p = packActive(s);
      next = remaining[0] ?? '';
      this.desk.assign(s.realm, next, zipPack(p), [...remaining, ...Object.keys(p.absent)]);
    }
    const keep = remaining.length === 0;
    if (pack) sim.enterPack(pack, keep);
    else sim.enterRealm(to, keep);
    for (const d of deps) sim.arrive(d);
    sim.enqueue({ type: 'join', playerId: this.desk.home.local, name: '' });
    this.sendOn(this.desk.session.friendsHere().filter((f) => f !== next));
  }

  /** Whether `friend` was just handed a realm to run (they are not sent on: their order is on its way). */
  private runsNow(friend: string): boolean {
    for (const r of this.desk.runners.values()) if (r.player === friend && !r.road) return true;
    return false;
  }

  /** Friends playing here knock again at the door, which knows where they play now (so they need not wait to knock). */
  private sendOn(friends: readonly string[]): void {
    for (const f of friends) this.desk.session.sendOn(f, this.desk.gate, 0);
  }
}
