/**
 * Checking and shaping co-op messages. Kept apart from the PeerJS connection so it can be tested
 * without a browser (scripts/coopSmoke.ts). Everything that comes from another computer is
 * `unknown` until it has been checked here.
 */
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';

export { isHostMessage } from './hostChecks';
import type { CheatValue, Entity, EntitySnapshot, Group, GuestMessage, Heart, HostMessage, InputSnapshot, ItemStack, JournalEntry, SharedLog, SimState, Tale, ThrowAim, WearRequest } from '../types';
import { isGroups } from '../types';
import { CONTENT, thingDef } from '../content';

export function isGuestMessage(v: unknown): v is GuestMessage {
  if (typeof v !== 'object' || v === null) return false;
  const t = (v as { t?: unknown }).t;
  if (t === 'hello') {
    const { name, making } = v as { name?: unknown; making?: unknown };
    const plain = making === undefined || (typeof making === 'object' && making !== null && Array.isArray((making as { skills?: unknown }).skills) && typeof (making as { look?: unknown }).look === 'object');
    const { build, cannot } = v as { build?: unknown; cannot?: unknown };
    const short = (x: unknown, max: number): boolean => x === undefined || (typeof x === 'string' && x.length <= max);
    return typeof name === 'string' && name.length <= 64 && plain && short(build, 64) && short(cannot, 128);
  }
  const ack = (v as { ack?: unknown }).ack;
  if (ack !== undefined && !(Number.isInteger(ack) && (ack as number) >= -1)) return false;
  if (t === 'ping') return true;
  if (t === 'input') {
    const { input, earlier } = v as { input?: unknown; earlier?: unknown };
    const ok = (i: unknown): boolean => typeof i === 'object' && i !== null && !Array.isArray(i);
    return ok(input) && (earlier === undefined || (Array.isArray(earlier) && earlier.length <= 4 && earlier.every(ok)));
  }
  if (t === 'party') return 'msg' in v;
  if (t === 'cheat') {
    const c = v as { cheat?: unknown; value?: unknown };
    return typeof c.cheat === 'string' && c.cheat.length <= 32 && cleanCheatValue(c.value) !== undefined;
  }
  return false;
}

/** A cheat's argument from a peer: a short id, a finite number, or nothing (undefined = refused). */
export function cleanCheatValue(v: unknown): CheatValue | undefined {
  if (v === null) return null;
  if (typeof v === 'string' && v.length <= 64) return v;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  return undefined;
}

/** Copies an input with only the fields we expect, so a peer can't smuggle extra state in or crash the host. */
export function cleanInput(raw: unknown): InputSnapshot {
  const i: Record<string, unknown> = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const n = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const b = (v: unknown): boolean => v === true;
  const clamp = (v: number): number => Math.max(-1, Math.min(1, v));
  const id = (v: unknown): string | null => (typeof v === 'string' && v.length <= 64 ? v : null);
  return {
    seq: Math.max(0, Math.floor(n(i.seq))),
    forward: clamp(n(i.forward)),
    strafe: clamp(n(i.strafe)),
    yaw: n(i.yaw),
    pitch: clamp(n(i.pitch)),
    ...(i.tilt === undefined ? {} : { tilt: Math.max(-1.5, Math.min(1.5, n(i.tilt))) }),
    sprint: b(i.sprint),
    crouch: b(i.crouch),
    jump: b(i.jump),
    jumpHeld: b(i.jumpHeld),
    attack: b(i.attack),
    block: b(i.block),
    interact: b(i.interact),
    grab: b(i.grab),
    cast: b(i.cast),
    prepare: Array.isArray(i.prepare) && i.prepare.length <= 24 && i.prepare.every((r) => typeof r === 'string' && r.length <= 32) ? [...(i.prepare as string[])] : null,
    drawing: Array.isArray(i.drawing) && i.drawing.length <= 24 && i.drawing.every((r) => typeof r === 'string' && r.length <= 32) ? [...(i.drawing as string[])] : null,
    useItem: id(i.useItem),
    dropItem: id(i.dropItem),
    throwItem: cleanThrow(i.throwItem),
    throwHeld: b(i.throwHeld),
    sheathe: b(i.sheathe),
    rest: b(i.rest),
    pickUp: typeof i.pickUp === 'number' && Number.isInteger(i.pickUp) ? i.pickUp : null,
    wear: cleanWear(i.wear),
    choice: typeof i.choice === 'number' && Number.isInteger(i.choice) ? i.choice : null,
    stow: cleanStow(i.stow),
    barter: cleanBarter(i.barter),
    craft: cleanCraft(i.craft),
    click: b(i.click),
    turnPiece: b(i.turnPiece),
    mapGo: Number.isInteger(i.mapGo) && (i.mapGo as number) >= 0 && (i.mapGo as number) < 256 ? (i.mapGo as number) : null,
  };
}

/** Ids in a work request: a recipe and the choices made for it (`forge?metal=iron&edge=keen`), short words only. */
const WORK_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** A work request as `startWork` reads it ('' stops the work), up to 16 choices; anything else is refused (null). */
export function cleanCraft(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 1200) return null;
  if (v === '') return '';
  const [recipe = '', choices, extra] = v.split('?');
  if (extra !== undefined || !WORK_ID.test(recipe)) return null;
  if (choices === undefined) return recipe;
  const parts = choices.split('&').filter(Boolean);
  const ok = parts.length <= 16 && parts.every((kv) => {
    const [k = '', val = '', more] = kv.split('=');
    return more === undefined && WORK_ID.test(k) && (val === '' || WORK_ID.test(val));
  });
  return ok ? v : null;
}

function cleanWear(v: unknown): WearRequest | null {
  if (typeof v !== 'object' || v === null) return null;
  const w = v as Record<string, unknown>;
  const short = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64;
  const on = typeof w.on === 'number' && Number.isInteger(w.on) ? { on: w.on } : {};
  if (w.do === 'wear' && short(w.item)) return short(w.slot) ? { do: 'wear', item: w.item, slot: w.slot, ...on } : { do: 'wear', item: w.item, ...on };
  if (w.do === 'wearFrom' && typeof w.entity === 'number' && Number.isInteger(w.entity)) return { do: 'wearFrom', entity: w.entity };
  if (w.do === 'remove' && short(w.region)) return { do: 'remove', region: w.region, ...on };
  return null;
}

function cleanThrow(v: unknown): ThrowAim | null {
  if (typeof v !== 'object' || v === null) return null;
  const t = v as Record<string, unknown>;
  const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const yaw = num(t.yaw);
  const lift = num(t.lift);
  const power = num(t.power);
  if (typeof t.item !== 'string' || t.item.length > 64 || yaw === null || lift === null || power === null) return null;
  return { item: t.item, yaw, lift: Math.max(-1.2, Math.min(1.2, lift)), power: Math.max(0, Math.min(1, power)) };
}

/**
 * Host side: notices when the party's shared record (journal, quests, places, factions) changed
 * since the last call and returns just the changed parts, or null when nothing did.
 */
/** Hearts are followed to about 2 m: enough for the snow line round one, seldom enough to send. */
const coarse = (v: number): number => Math.round(v / 2) * 2;

export class SharedLogTracker {
  /** The journal's lines as last sent (the same objects): a split party's realm runner can rewrite earlier lines. */
  private sent: JournalEntry[] | null = null;
  private quests = '';
  private places = '';
  private factions = '';
  private ships = '';
  private hearts = '';
  private tales = '';

  next(state: SimState): SharedLog | null {
    const quests = JSON.stringify(state.quests);
    let found = 0;
    for (const l of state.locations) found += (l.discovered ? 1 : 0) + (l.heard?.length ?? 0) * 1000;
    const places = `${state.locations.length}|${found}`;
    const factions = JSON.stringify(state.factions);
    const ships = legsKey(state);
    const hearts = JSON.stringify((state.hearts ?? []).map(({ told: _, turn: _t, ...h }) => ({ ...h, x: coarse(h.x), y: coarse(h.y), z: coarse(h.z), high: coarse(h.high) })));
    const tales = JSON.stringify((state.ledger?.tales ?? []).filter((t) => t.held === 'out' || t.held === 'home').map(({ knew: _, ...t }) => t));
    const from = this.sent ? journalFrom(this.sent, state.journal) : 0;
    if (this.sent && from === state.journal.length && from === this.sent.length && quests === this.quests && places === this.places && factions === this.factions && ships === this.ships && hearts === this.hearts && tales === this.tales) return null;
    const log: SharedLog = { journalFrom: from, journal: state.journal.slice(from) };
    if (quests !== this.quests) {
      log.quests = state.quests;
      log.nextQuestId = state.nextQuestId;
    }
    if (places !== this.places) log.locations = state.locations;
    if (factions !== this.factions) log.factions = state.factions;
    if (ships !== this.ships && state.groups) log.groups = { list: shipsOf(state).map(({ word: _, cargo: _c, ...g }) => ({ ...g, needs: {}, ...(g.via ? { via: g.via.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })) } : {}) })), next: state.groups.next };
    if (hearts !== this.hearts) log.hearts = JSON.parse(hearts) as Heart[];
    if (tales !== this.tales) log.tales = JSON.parse(tales) as Tale[];
    this.tales = tales;
    this.hearts = hearts;
    this.sent = state.journal.slice();
    this.quests = quests;
    this.places = places;
    this.factions = factions;
    this.ships = ships;
    return log;
  }
}

/** The groups a friend draws far off: those with a ship (the rest are the host's alone). */
const shipsOf = (state: SimState): Group[] => (state.groups?.list ?? []).filter((g) => CONTENT.groups[g.kind]?.ship);

/** What a friend needs of the sky companies, as a key that changes only when a leg does (needs grow every look and are not sent). */
function legsKey(state: SimState): string {
  let k = '';
  for (const f of shipsOf(state)) k += `${f.id},${f.kind},${f.stage},${f.start},${f.end},${f.to.x},${f.to.y},${f.live?.[0] ?? ''},${f.lost ? 1 : 0},${f.high ?? ''};`;
  return k;
}

/** The first line of `now` that is not as `was` had it (usually only new lines are added, which the first test finds at once). */
function journalFrom(was: readonly JournalEntry[], now: readonly JournalEntry[]): number {
  const n = Math.min(was.length, now.length);
  if (n === 0 || was[n - 1] === now[n - 1]) {
    // Lines only added (or none): the same objects up to here.
    if (n === 0 || was[0] === now[0]) return n;
  }
  for (let i = 0; i < n; i++) {
    const a = was[i];
    const b = now[i];
    if (a === b) continue;
    if (!a || !b || a.text !== b.text || a.tick !== b.tick || a.day !== b.day) return i;
  }
  return n;
}

/** Guest side: lays the host's shared record over our copy of the world. */
export function applySharedLog(state: SimState, log: SharedLog): void {
  const from = Math.max(0, Math.min(state.journal.length, Math.floor(log.journalFrom)));
  state.journal.length = from;
  for (const j of log.journal) state.journal.push(j);
  if (log.quests) state.quests = log.quests;
  if (typeof log.nextQuestId === 'number') state.nextQuestId = log.nextQuestId;
  if (log.locations) state.locations = log.locations;
  if (log.factions) state.factions = log.factions;
  if (log.hearts) state.hearts = log.hearts;
  if (log.tales) (state.ledger ??= { books: {} }).tales = log.tales;
  if (log.groups && isGroups(log.groups)) state.groups = log.groups;
}

/** A friend's lasting id as they sent it: short letters and digits only, or null (then their connection id is used). */
export function cleanFriendId(v: unknown): string | null {
  return typeof v === 'string' && /^[a-z0-9]{8,32}$/.test(v) ? `f-${v}` : null;
}

/** Travellers and whatever a traveller carries reach every friend, wherever they are. */
export function alwaysSent(state: SimState, e: Entity): boolean {
  return !!e.player || (e.heldBy !== null && !!state.entities.get(e.heldBy)?.player);
}

/**
 * Who sees what, whole: everything within `radius` metres of their traveller, and what `alwaysSent` sends.
 * Far things are left out (they are not drawn anyway). The line itself sends only changes (net/feed.ts).
 */
export function snapshotFor(state: SimState, playerId: string, radius: number): EntitySnapshot {
  const id = state.players[playerId];
  const me = id !== undefined ? state.entities.get(id) : undefined;
  const r2 = radius * radius;
  const entities: Entity[] = [];
  for (const e of state.entities.values()) {
    if (e.dead) continue;
    if (!me || alwaysSent(state, e)) {
      entities.push(e);
      continue;
    }
    const dx = e.pos.x - me.pos.x;
    const dy = e.pos.y - me.pos.y;
    if (dx * dx + dy * dy <= r2 && !thingDef(CONTENT, e.def).unshared) entities.push(e);
  }
  return { tick: state.tick, entities, weather: state.weather, players: state.players };
}

/**
 * The fast road's wire format: the message as JSON, squeezed with deflate. Several times cheaper for
 * the host to make than PeerJS's own packer (which cost more than running the world itself, for every
 * friend, ten times a second) and small enough to go out as a few packets, so one lost packet rarely
 * loses an update. Only plain data travels this way (the save goes by the sure road).
 */
export function packFast(msg: HostMessage | GuestMessage): Uint8Array {
  return deflateSync(strToU8(JSON.stringify(msg)), { level: 1 });
}

/** Undoes packFast; anything that is not a packed message comes back as null (then checked like any message). */
export function unpackFast(raw: unknown): unknown {
  try {
    const bytes = raw instanceof Uint8Array ? raw : raw instanceof ArrayBuffer ? new Uint8Array(raw) : null;
    return bytes ? (JSON.parse(strFromU8(inflateSync(bytes))) as unknown) : null;
  } catch {
    return null;
  }
}

function cleanBarter(v: unknown): InputSnapshot['barter'] {
  if (!v || typeof v !== 'object') return null;
  const b = v as Record<string, unknown>;
  const list = (l: unknown): ItemStack[] | null =>
    Array.isArray(l) && l.length <= 40 && l.every((s) => s && typeof s === 'object' && typeof (s as ItemStack).id === 'string' && (s as ItemStack).id.length <= 64 && Number.isInteger((s as ItemStack).count) && (s as ItemStack).count > 0)
      ? (l as ItemStack[]).map((s) => ({ id: s.id, count: s.count }))
      : null;
  const give = list(b.give);
  const take = list(b.take);
  return give && take ? { give, take } : null;
}

function cleanStow(v: unknown): InputSnapshot['stow'] {
  if (!v || typeof v !== 'object') return null;
  const s = v as Record<string, unknown>;
  return typeof s.entity === 'number' && Number.isInteger(s.entity) && typeof s.item === 'string' && s.item.length <= 64 ? { entity: s.entity, item: s.item, put: s.put === true } : null;
}
