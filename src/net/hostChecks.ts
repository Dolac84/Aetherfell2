// Friend side: checking every message from the host before any of it touches our world (a host on another or broken build cannot crash us)
import type { HostMessage } from '../types';

const int = (v: unknown): v is number => Number.isInteger(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown, max = 64): v is string => typeof v === 'string' && v.length <= max;
const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const vec = (v: unknown): boolean => obj(v) && num(v.x) && num(v.y);
const list = (v: unknown, max: number, each: (x: unknown) => boolean): boolean => Array.isArray(v) && v.length <= max && v.every(each);
const nums = (v: unknown): boolean => Array.isArray(v) && v.every(num);

/** Most of anything in one message: far above what a megacity sends, far below what could stall us. */
const MAX_THINGS = 200_000;
const MAX_EVENTS = 50_000;

/** Fields every thing has that our game reads without asking: they may change, never go, and must be numbers (`pos` a point). */
const NUMBERS = new Set(['z', 'angle', 'hp', 'born']);
const KEPT = new Set(['id', 'def', 'pos', ...NUMBERS]);

function thing(v: unknown): boolean {
  return obj(v) && int(v.id) && str(v.def) && vec(v.pos) && num(v.z) && num(v.angle) && num(v.hp) && int(v.born) && (v.vel === undefined || vec(v.vel));
}

function patchField(k: string, v: unknown): boolean {
  if (k.length > 64 || k.split('.').length > 2 || k === 'id') return false;
  if (NUMBERS.has(k)) return num(v);
  if (k === 'def') return str(v);
  if (k === 'pos') return vec(v);
  if (k === 'pos.x' || k === 'pos.y') return num(v);
  return true;
}

function patch(v: unknown): boolean {
  if (!Array.isArray(v) || v.length < 2 || v.length > 3 || !int(v[0]) || !obj(v[1])) return false;
  const set = v[1];
  if (!Object.keys(set).every((k) => patchField(k, set[k]))) return false;
  return v[2] === undefined || list(v[2], 256, (k) => str(k) && !KEPT.has(k as string) && !(k as string).startsWith('pos.'));
}

/** The events our own world takes in (tiles, cells, realms) are checked to the field; the rest are only drawn and heard. */
function event(v: unknown): boolean {
  if (!obj(v) || !str(v.type, 32)) return false;
  if (v.entity !== undefined && !int(v.entity)) return false;
  if (v.type === 'tileChanged') return int(v.x) && int(v.y) && obj(v.cell) && v.cell.kind !== undefined;
  if (v.type === 'volumeChanged') return obj(v.brick) && int(v.brick.bx) && int(v.brick.by) && int(v.brick.bz) && nums(v.brick.shape) && nums(v.brick.mat);
  if (v.type === 'realmChanged') return str(v.realm) && num(v.x) && num(v.y);
  return true;
}

function snap(s: unknown): boolean {
  if (!obj(s) || !int(s.tick) || !int(s.base) || !obj(s.weather) || !obj(s.players)) return false;
  const players = s.players;
  if (!Object.keys(players).every((k) => k.length <= 64 && int(players[k]))) return false;
  return list(s.put, MAX_THINGS, thing) && list(s.patch, MAX_THINGS, patch) && list(s.gone, MAX_THINGS, int);
}

function shared(log: unknown): boolean {
  if (!obj(log) || !int(log.journalFrom) || log.journalFrom < 0 || !list(log.journal, 100_000, obj)) return false;
  return (log.quests === undefined || list(log.quests, 10_000, obj)) && (log.nextQuestId === undefined || int(log.nextQuestId)) && (log.locations === undefined || list(log.locations, 100_000, obj)) && (log.factions === undefined || obj(log.factions)) && (log.tales === undefined || list(log.tales, 1000, (t) => obj(t) && int(t.id) && str(t.item) && str(t.dead) && str(t.town) && str(t.how))) && (log.hearts === undefined || list(log.hearts, 10_000, (h) => obj(h) && str(h.thing) && num(h.x) && num(h.y) && num(h.high) && (h.seat === undefined || (obj(h.seat) && num(h.seat.cx) && num(h.seat.cy)))));
}

/** Whether a message from the host is one we can take: every kind, and each to the fields our game relies on. */
export function isHostMessage(v: unknown): v is HostMessage {
  if (!obj(v)) return false;
  switch (v.t) {
    case 'welcome':
      return str(v.playerId) && v.playerId.length > 0 && (v.save instanceof Uint8Array || v.save instanceof ArrayBuffer) && (v.build === undefined || str(v.build));
    case 'refuse':
      return str(v.build);
    case 'shared':
      return shared(v.log);
    case 'snap':
      return snap(v.snap);
    case 'events':
      return list(v.events, MAX_EVENTS, event);
    case 'go':
      return str(v.station, 128) && v.station.length > 0 && (v.wait === undefined || (typeof v.wait === 'number' && v.wait >= 0 && v.wait <= 10_000));
    case 'party':
      return 'msg' in v;
    default:
      return false;
  }
}
