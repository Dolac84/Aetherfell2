// Barks: talkers blurt out a line when their brain changes plan or something happens to or near them (lines are data)
import type { AiData, Content, Entity, SimContext, SimSystem } from '../../types';
import { countryOf } from '../world/countries';
import { feelingOf, fillText, lineSeconds, hauntNow, overcastAt, isCreature, isDark, isFollower, pressing, seasonOf, thingDef } from '../../content';
import { rankGreeting } from '../guilds';
import { alarmOf, sensesOf } from '../sight';
import { sees } from '../witness';
import { warnOf } from './placeTalk';
import { nearness } from './familyTalk';
import { givenName } from '../kin';
import { noticed } from './notice';
import { act } from '../acting';

/** Ticks a cry at a foe lasts. */
const CRYING = 18;

/**
 * One generic system for every talker (a thing with `speech.barks`): the moment word ('hurt', 'do.flee', 'go.home',
 * 'fire'...) picks a line from its bark set (content/barks*.ts) and it is said as an ordinary 'say' (a bubble over the
 * head and the speaker's own voice). Moments come from this tick's events (blows, deaths, fire, thunder, spells,
 * statuses) and, once a second per talker, from its own state: the behaviour its brain is on, where its routine sends
 * it, joining or leaving the party, loot lying near, a traveller close by, idle chatter. Only talkers a traveller could
 * hear bark, each keeps quiet a while after speaking, and each moment has its own odds, so a town murmurs but never chatters.
 */
export const barkSystem: SimSystem = (ctx: SimContext) => {
  const { state, content } = ctx;
  const R = content.barkRules;
  const travellers: Entity[] = [];
  for (const id of Object.values(state.players)) {
    const e = state.entities.get(id);
    if (e?.player && !e.dead) travellers.push(e);
  }
  if (travellers.length === 0) return;
  const near = (x: number, y: number, r: number): boolean => travellers.some((p) => (p.pos.x - x) ** 2 + (p.pos.y - y) ** 2 < r * r);
  const say = (e: Entity | undefined, moment: string, who?: Entity, by?: Entity): boolean => (e ? speak(ctx, e, moment, who, { by: nameOf(content, by) }) : false);
  // Everyone who saw it (one at most speaks up: the first who has a line and passes the odds).
  const around = (x: number, y: number, moment: (e: Entity) => string | null, who?: Entity, by?: Entity): void => {
    for (const e of ctx.query.near(x, y, R.sees)) {
      const m = moment(e);
      if (m && say(e, m, who, by)) return;
    }
  };
  const lastBlow = new Map<number, number>();
  for (const ev of ctx.heard) {
    switch (ev.type) {
      case 'hit': {
        lastBlow.set(ev.target, ev.source);
        const t = state.entities.get(ev.target);
        if (!t || t.dead) break;
        const low = t.hp < (thingDef(content, t.def).health?.hp ?? 1) * 0.3;
        const src = state.entities.get(ev.source);
        say(t, ev.parried || ev.blocked ? 'block' : low ? 'lowHealth' : 'hurt', src);
        if (t.actor && !ev.blocked && !ev.parried) around(ev.x, ev.y, (e) => (e === t || e === src ? null : 'sawHurt'), t, src);
        break;
      }
      case 'death': {
        const dead = state.entities.get(ev.entity);
        const killer = lastBlow.get(ev.entity);
        if (!dead?.actor) break;
        const by = killer !== undefined ? state.entities.get(killer) : undefined;
        if (say(by, 'kill', dead)) break;
        around(ev.x, ev.y, (e) => (e.id === ev.entity ? null : e.faction === dead.faction ? 'allyDied' : 'deathNear'), dead, by);
        break;
      }
      case 'ignited':
        around(ev.x, ev.y, () => 'fire');
        break;
      case 'spellCast':
        around(ev.x, ev.y, (e) => (e.id === ev.entity ? null : 'magic'), state.entities.get(ev.entity));
        break;
      case 'propBroken':
        around(ev.x, ev.y, () => 'broke');
        break;
      case 'thunder':
        for (const p of travellers) around(p.pos.x, p.pos.y, () => 'thunder');
        break;
      case 'fallingStar':
        // Only one bright enough to see from the corner of an eye, and only who has clear sky over them.
        if (ev.bright < content.sky.nightSky.falling.fireball) break;
        for (const p of travellers) if (overcastAt(content.sky, state.weather, p.pos.x, p.pos.y) < 0.5) around(p.pos.x, p.pos.y, (e) => (state.volume.openSky(e.pos.x, e.pos.y, e.z + 1.8) ? 'fallingStar' : null));
        break;
      case 'rain':
        if (content.realms[state.realm]?.sky !== false) around(ev.x, ev.y, (e) => (state.volume.openSky(e.pos.x, e.pos.y, e.z + 1.8) ? 'rain' : null));
        break;
      case 'woken':
        say(state.entities.get(ev.entity), 'woken');
        break;
      case 'thrown':
        say(state.entities.get(ev.entity), 'throw');
        break;
      case 'statusOn':
        say(state.entities.get(ev.entity), `status.${ev.status}`);
        break;
      case 'severed': {
        const t = state.entities.get(ev.entity);
        if (!say(t, 'maimed')) around(ev.x, ev.y, (e) => (e === t ? null : 'sawMaimed'), t);
        break;
      }
      case 'itemBroke':
        if (ev.entity === undefined) around(ev.x, ev.y, () => 'gearBroke');
        break;
      case 'trapSprung':
        around(ev.x, ev.y, (e) => (e.id === ev.entity ? 'trapped' : 'trap'), state.entities.get(ev.entity));
        break;
      case 'shatter':
        around(ev.x, ev.y, () => 'shatter');
        break;
      case 'froze':
        around(ev.x, ev.y, () => 'froze');
        break;
      case 'strain':
        around(ev.x, ev.y, () => 'thinIce');
        break;
      case 'doused':
        around(ev.x, ev.y, () => 'doused');
        break;
      case 'glide': {
        const g = state.entities.get(ev.entity);
        if (ev.open && g) around(g.pos.x, g.pos.y, (e) => (e === g ? null : 'sawGlide'), g);
        break;
      }
      case 'border': {
        // The ones walking with them have something to say of the new country; whoever comes from there most of all.
        const p = state.entities.get(ev.player);
        const land = ev.land;
        if (p) around(p.pos.x, p.pos.y, (e) => (!isFollower(content, e) ? null : land === null ? 'leave' : e.npc?.country === land ? 'enter.home' : `enter.${land}`));
        break;
      }
      case 'filched':
        around(ev.x, ev.y, (e) => (isFollower(content, e) ? 'filched' : null), state.entities.get(ev.player));
        break;
      case 'ward': {
        const p = state.entities.get(ev.player);
        if (p) around(p.pos.x, p.pos.y, (e) => (isFollower(content, e) ? `into.${ev.name}` : null), p);
        break;
      }
      case 'weatherShift':
        for (const p of travellers) around(p.pos.x, p.pos.y, () => 'weather');
        break;
      case 'pickup': {
        const p = state.entities.get(ev.player);
        if (p) around(p.pos.x, p.pos.y, (e) => (e === p ? null : 'sawPickup'), p);
        break;
      }
      case 'locked':
      case 'doorJammed':
        if ('entity' in ev) say(state.entities.get(ev.entity), 'locked');
        break;
      default:
        break;
    }
  }
  // Once a second each talker looks at its own plan.
  const night = isDark(content, state.realm, state.weather);
  const A = content.rules.senses.alarm;
  for (const e of ctx.query.lively()) {
    if ((state.tick + e.id) % 20 !== 0 || e.dead || !isCreature(e) || !barksOf(content, e) || !near(e.pos.x, e.pos.y, R.heard)) continue;
    // A cry has the mouth: words come after it.
    if (e.ai.temper?.due || state.tick - (e.ai.cry ?? -1e9) < CRYING) continue;
    if (e.ai.asleep) {
      say(e, 'asleep');
      continue;
    }
    const follower = isFollower(content, e);
    const doing = e.ai.doing ?? '';
    const place = e.ai.doing === 'routine' ? hauntNow(content, state, e) : '';
    // First seen: what it is already doing is no news.
    const b = (e.ai.bark ??= { at: -1e9, doing, place, follower, loot: -1, greet: -1e9 });
    const foe = e.ai.target !== null ? state.entities.get(e.ai.target) : undefined;
    if (follower !== b.follower) {
      b.follower = follower;
      say(e, follower ? 'hired' : 'dismissed');
    } else if (doing !== b.doing) {
      b.doing = doing;
      // After the one traveller they have a score with, they say so.
      const own = doing === 'hunt' && e.scores?.some((s) => s.with === foe?.player?.name && !s.settled);
      if (doing && !(own && say(e, 'do.hunt.rival', foe))) say(e, `do.${doing}`, foe);
    } else if (place !== b.place) {
      b.place = place;
      if (place) say(e, `go.${place}`) || say(e, place === 'home' ? '' : 'go.work');
    } else if (!foe && !e.ai.chat) {
      const loot = ctx.query.near(e.pos.x, e.pos.y, 5).find((o) => o.item && o.heldBy === null && o.id !== b.loot);
      const p = travellers.find((t) => (t.pos.x - e.pos.x) ** 2 + (t.pos.y - e.pos.y) ** 2 < 16);
      const near = travellers.find((t) => (t.pos.x - e.pos.x) ** 2 + (t.pos.y - e.pos.y) ** 2 < A.within ** 2 && t.faction !== e.faction);
      const cue = near && (sensesOf(ctx, e)?.alarm ?? 0) > 0 && state.tick - (b.alarm ?? -1e9) > R.alarm ? alarmOf(ctx, near, e) : undefined;
      const eyed = b.follower ? undefined : travellers.find((t) => Math.hypot(t.pos.x - e.pos.x, t.pos.y - e.pos.y) < content.seen.within);
      if (loot) {
        b.loot = loot.id;
        say(e, 'loot');
      } else if (eyed && noticed(ctx, e, eyed)) {
        b.greet = state.tick;
      } else if (cue?.say && near && sees(ctx, e, near.pos.x, near.pos.y, near.z + 1.2)) {
        if (say(e, cue.say, near)) b.alarm = state.tick;
      } else if (p && state.tick - b.greet > 1200) {
        b.greet = state.tick;
        const word = warnOf(ctx, e, p);
        const rank = word ? '' : rankGreeting(ctx, e, p);
        if (word) utter(ctx, e, word);
        else if (rank) {
          // A fellow of the guild: they turn to you and name you by your rank.
          if (e.ai.mode === 'idle') e.angle = Math.atan2(p.pos.y - e.pos.y, p.pos.x - e.pos.x);
          utter(ctx, e, rank);
        }
        else say(e, night && linesFor(content, e, 'greetNight') ? 'greetNight' : 'greet', p);
      } else if (e.ai.mode === 'idle' || e.ai.mode === 'wander') {
        // With the one they go about with (or a child of theirs) at their side, that is what is on their mind.
        const kin = e.npc ? ctx.query.near(e.pos.x, e.pos.y, 4).find((o) => o !== e && o.npc && !o.dead && nearness(ctx, e, o)) : undefined;
        if (kin && dice(state.tick, e.id, 67) < 0.5) say(e, 'idle', kin);
        else say(e, idleMoment(ctx, e, night));
      }
    }
  }
};

/** The far country someone stands in, under the open sky. */
export function landOf(ctx: SimContext, e: Entity): string | undefined {
  return ctx.content.realms[ctx.state.realm]?.ground === 'surface' ? countryOf(ctx.state.seed, e.pos.x, e.pos.y) : undefined;
}

/** What an idle moment is about: often the season (the next one, once it is near), by night the night. */
function idleMoment(ctx: SimContext, e: Entity, night: boolean): string {
  const w = ctx.state.weather;
  // In a far country, the country itself is what is always on people's minds.
  const land = landOf(ctx, e);
  if (land && dice(ctx.state.tick, e.id, 61) < 0.6 && linesFor(ctx.content, e, `land.${land}`)) return `land.${land}`;
  // In a city, the part of it they live in is what they talk of.
  const ward = e.npc?.ward;
  if (ward && !night && dice(ctx.state.tick, e.id, 63) < 0.6 && linesFor(ctx.content, e, `ward.${ward}`)) return `ward.${ward}`;
  if (!land && ctx.content.realms[ctx.state.realm]?.sky !== false && dice(ctx.state.tick, e.id, 61) < 0.45) {
    const now = seasonOf(w).id;
    const soon = seasonOf({ day: w.day + 1.5, time: w.time }).id;
    const m = soon !== now ? `before.${soon}` : `season.${now}`;
    if (linesFor(ctx.content, e, m)) return m;
  }
  return night && linesFor(ctx.content, e, 'idleNight') ? 'idleNight' : 'idle';
}

function barksOf(c: Content, e: Entity): string | undefined {
  return thingDef(c, e.def).speech?.barks;
}

function linesFor(c: Content, e: Entity, moment: string): readonly string[] | undefined {
  const set = barksOf(c, e);
  const l = set ? c.barks[set]?.[moment] : undefined;
  return l && l.length > 0 ? l : undefined;
}

/**
 * A moment's lines for this speaker: by how it feels about {who} (.friend/.foe); else, `personal` of the time, by one of
 * its own traits (a pressing need, a keen like); else by its temper (.bold/.timid); else its own.
 */
function linesOf(ctx: SimContext, e: Entity, moment: string, who: Entity | undefined, roll: (k: number) => number): readonly string[] | undefined {
  const { content } = ctx;
  if (who && who !== e) {
    const near = nearness(ctx, e, who);
    const theirs = near && linesFor(content, e, `${moment}.${near}`);
    if (theirs) return theirs;
    const f = feelingOf(ctx.state.factions, e, who);
    const l = f > content.barkRules.friend ? linesFor(content, e, `${moment}.friend`) : f < -content.barkRules.friend ? linesFor(content, e, `${moment}.foe`) : undefined;
    if (l) return l;
  }
  const own = traitsOf(ctx, e).map((t) => linesFor(content, e, `${moment}.${t}`)).filter((l) => l !== undefined);
  if (own.length && roll(3) < content.barkRules.personal) return own[Math.floor(roll(5) * own.length)];
  return linesFor(content, e, `${moment}.${e.ai?.likes?.panic ? 'timid' : 'bold'}`) ?? linesFor(content, e, moment);
}

/** What sets this person apart right now: their pressing needs (most pressing first), then the like they hold well above their kind's. */
export function traitsOf(ctx: SimContext, e: Entity): string[] {
  const R = ctx.content.barkRules;
  const out = pressing(e.actor?.sheet.needs, R.pressing).map(([id]) => id);
  const base = thingDef(ctx.content, e.def).mind?.likes;
  let best = R.keen;
  let keen = '';
  for (const [k, v] of Object.entries(e.ai?.likes ?? {})) {
    const b = base?.[k as keyof typeof base] ?? 0;
    if (b > 0 && (v ?? 0) / b >= best) [best, keen] = [(v ?? 0) / b, k];
  }
  if (keen) out.push(keen);
  return out;
}

/** Its own dice from three numbers: words never shift the world's shared randomness. */
export function dice(tick: number, id: number, salt: number): number {
  let h = Math.imul(tick ^ Math.imul(id, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b), 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x27d4eb2f);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Lines said aloud lately (text, tick, where): what a crowd just said, so nobody echoes it and a crowd takes turns. Only how
 * things sound depends on it, so it lives beside the state, not in it (never saved, never sent). */
type Voiced = { text: string; tick: number; x: number; y: number }[];
const voicedBy = new WeakMap<object, Voiced>();
function voiced(ctx: SimContext): Voiced {
  let v = voicedBy.get(ctx.state);
  if (!v) voicedBy.set(ctx.state, (v = []));
  const old = ctx.state.tick - ctx.content.barkRules.again / ctx.dt;
  while (v.length && ((v[0]?.tick ?? 0) < old || v.length > 96)) v.shift();
  return v;
}

/** The crowd within `airtime.within` of this speaker has had its say for now. */
export function crowded(ctx: SimContext, e: Entity): boolean {
  const A = ctx.content.barkRules.airtime;
  const since = ctx.state.tick - A.secs / ctx.dt;
  let n = 0;
  for (const s of voiced(ctx)) if (s.tick >= since && (s.x - e.pos.x) ** 2 + (s.y - e.pos.y) ** 2 < A.within * A.within && ++n >= A.lines) return true;
  return false;
}

/** Folk talk aloud close by: nobody mutters over them. */
export function beside(ctx: SimContext, e: Entity): boolean {
  return ctx.query.near(e.pos.x, e.pos.y, ctx.content.barkRules.airtime.within).some((n) => n.ai?.chat && !n.ai.chat.hushed);
}

/** One of these lines, from the roll, passing over any said aloud within `again` seconds while another is left. */
export function fresh(ctx: SimContext, lines: readonly string[], roll: number): string {
  return freshOf(ctx, lines, roll, (l) => l);
}

/** The same, of lines as written, told apart by their words once filled in. */
function freshOf(ctx: SimContext, lines: readonly string[], roll: number, fill: (l: string) => string): string {
  const recent = new Set(voiced(ctx).map((s) => s.text));
  const at = Math.floor(roll * lines.length);
  for (let k = 0; k < lines.length; k++) {
    const l = lines[(at + k) % lines.length] ?? '';
    if (!recent.has(fill(l))) return l;
  }
  return lines[at] ?? '';
}

/** Says a line for this moment if the speaker has one, a traveller is near enough to hear, it has been quiet long enough and the odds allow. */
export function speak(ctx: SimContext, e: Entity, moment: string, who?: Entity, vars?: Readonly<Record<string, string>>): boolean {
  const { state, content } = ctx;
  const R = content.barkRules;
  if (e.player || e.dead || !e.ai || !moment) return false;
  // Asleep, all that comes is a snore.
  if (e.ai.asleep && moment !== 'asleep') return false;
  // Lying low with the party: not a word, unless it is a cry of pain.
  if (e.actor?.crouch && !e.ai.yielded && moment !== 'hurt' && moment !== 'lowHealth') return false;
  if (!linesOf(ctx, e, moment, who, () => 0) || !heardBy(ctx, e)) return false;
  // In the middle of a talk nobody hums to themselves or hails a passer-by.
  if (R.airtime.calm.some((c) => moment.startsWith(c)) && (e.ai.chat || crowded(ctx, e))) return false;
  const b = barkOf(ctx, e.ai, e);
  if (state.tick - b.at < R.quiet / ctx.dt) return false;
  if (dice(state.tick, e.id, moment.length + moment.charCodeAt(0)) >= (R.odds[moment] ?? R.odds[moment.split('.')[0] ?? ''] ?? R.chance)) return false;
  if (R.airtime.calm.some((c) => moment.startsWith(c)) && moment !== 'greet' && beside(ctx, e)) return false;
  const text = lineFor(ctx, e, moment, who, vars);
  if (text === null) return false;
  utter(ctx, e, text);
  return true;
}

/** A line for this moment from the speaker's set, filled in, or null if it has none (no odds, no quiet: conversation uses it too, and takes the line's cue by `cued`). */
export function lineFor(ctx: SimContext, e: Entity, moment: string, who?: Entity, vars?: Readonly<Record<string, string>>, cued?: (cue: string | undefined) => void): string | null {
  const { state, content } = ctx;
  if (!e.ai) return null;
  const roll = (k: number): number => dice(state.tick, e.id, moment.length + k);
  const lines = linesOf(ctx, e, moment, who, roll);
  if (!lines) return null;
  const words = {
    ...vars,
    name: e.called ?? e.npc?.name ?? thingDef(content, e.def).name,
    foe: nameOf(content, e.ai.target !== null ? state.entities.get(e.ai.target) : who),
    who: e.npc && who?.npc && e.npc.locationId === who.npc.locationId ? givenName(who.npc.name) : nameOf(content, who),
    place: vars?.place ?? placeName(content, barkOf(ctx, e.ai, e).place),
  };
  const raw = freshOf(ctx, lines, roll(7), (l) => sentences(fillText(cueOf(l)[0], words)));
  const [text, cue] = cueOf(raw);
  cued?.(cue);
  return sentences(fillText(text, words));
}

/** A line's words, and what it calls for from whoever speaks next (`words|cue`). */
function cueOf(line: string): [string, string | undefined] {
  const at = line.lastIndexOf('|');
  return at < 0 ? [line, undefined] : [line.slice(0, at), line.slice(at + 1)];
}

/** Says it aloud (bubble, voice and, in a talk, hands) if a traveller is near enough to hear; the speaker's barks keep quiet a while after. Returns the seconds it takes to say. */
export function utter(ctx: SimContext, e: Entity, text: string): number {
  if (!text || !e.ai) return 0;
  const { state } = ctx;
  const secs = lineSeconds(thingDef(ctx.content, e.def).speech?.voice, e.id, text);
  barkOf(ctx, e.ai, e).at = state.tick + Math.round(secs / ctx.dt);
  if (e.ai.chat?.hushed || !heardBy(ctx, e)) return secs;
  ctx.emit({ type: 'say', speaker: e.id, text });
  if (e.ai.chat && (!e.actor?.act || e.actor.act.stance === 'talk')) act(state, e, 'talk', Math.max(1, secs));
  voiced(ctx).push({ text, tick: state.tick, x: e.pos.x, y: e.pos.y });
  return secs;
}

function barkOf(ctx: SimContext, ai: AiData, e: Entity): NonNullable<AiData['bark']> {
  return (ai.bark ??= { at: -1e9, doing: ai.doing ?? '', place: '', follower: isFollower(ctx.content, e), loot: -1, greet: -1e9 });
}

/** A traveller is near enough to hear this speaker. */
function heardBy(ctx: SimContext, e: Entity): boolean {
  const r = ctx.content.barkRules.heard;
  for (const id of Object.values(ctx.state.players)) {
    const p = ctx.state.entities.get(id);
    if (p && !p.dead && (p.pos.x - e.pos.x) ** 2 + (p.pos.y - e.pos.y) ** 2 < r * r) return true;
  }
  return false;
}

/** Each sentence starts with a capital, as names like 'the wolf' may open one. */
export function sentences(text: string): string {
  return text.replace(/(^|[.!?]\s+)([a-z])/g, (_m, a: string, c: string) => a + c.toUpperCase());
}

/** Someone as words: a traveller or person by name, anything else as 'the wolf'. */
export function nameOf(c: Content, e: Entity | undefined): string {
  if (!e) return 'you';
  return e.player?.name ?? e.called ?? e.npc?.name ?? `the ${thingDef(c, e.def).name.toLowerCase()}`;
}

/** A place word as words: 'the square', 'the fields', 'the tavern'. */
function placeName(c: Content, word: string): string {
  if (word === 'home' || word === '') return 'home';
  if (word === 'square') return 'the square';
  if (word === 'edge' || word === 'field') return 'the fields';
  return `the ${(c.structures[word]?.name ?? word).toLowerCase()}`;
}
