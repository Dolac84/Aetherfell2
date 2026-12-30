// The art and sound judge, in the browser page it opens: plays one ask through the game's own GameAudio into a buffer, on a clock moved by hand
import { CONTENT, thingDef } from '../../src/content';
import { GameAudio } from '../../src/audio/gameAudio';
import { MiniMap } from '../../src/render/miniMap';
import { AMBIENT_SOUNDS } from '../../src/audio/ambientSounds';
import { MOOD_CRIES } from '../../src/audio/sfx';
import { playPart } from '../../src/audio/sfx/part';
import { type Ask, eventOf, flatWorld, stage } from './stage';

const RATE = 48000;
const TICK = 1 / 20;
/** Seconds the room is traced before the sound, cut off the recording. */
const LEAD = 0.5;
/** One world for every sound: making one costs more than playing a sound in it. */
let kept: ReturnType<typeof flatWorld> | undefined;
let clock = 0;
let timers: { at: number; run: () => void }[] = [];
performance.now = () => clock * 1000;
(window as unknown as { setTimeout: (f: () => void, ms?: number) => number }).setTimeout = (f, ms = 0) => timers.push({ at: clock + ms / 1000, run: f });

const VOICES = [...MOOD_CRIES, 'call', 'growl', 'hurt', 'death', 'attack'];
type Hidden = { heard: number; ambience: { update(): void } | null };
/** An event's name; `voice` who= what=; an ambient sound's name; `music` style=; `world` = everything heard standing there. */
async function play(ask: Ask, events: readonly string[], secs: number, take: number): Promise<string> {
  const { name, opts } = ask;
  // The same dice for a sound whatever was played before it.
  let seed = [...JSON.stringify(ask)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261 + take);
  Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  clock = 0;
  timers = [];
  const off = new OfflineAudioContext(2, Math.ceil((secs + LEAD) * RATE), RATE);
  (window as unknown as { AudioContext: unknown }).AudioContext = function () { return off; };
  const live = name === 'world' || name === 'music';
  // One sound is scheduled whole, the clock moved by hand, then rendered at once: pausing the browser's renderer each tick (as `live` must, for sounds that end and free their voices) now and then never wakes.
  if (!live) Object.defineProperty(off, 'currentTime', { get: () => clock });
  const st = stage(opts, name === 'world' ? flatWorld() : (kept ??= flatWorld()));
  const { sim, me, who } = st;
  const a = new GameAudio();
  const hid = a as unknown as Hidden;
  hid.heard = 1;
  a.setMix({ master: 0.7, music: name === 'music' ? 0.8 : 0, effects: 1, ambience: 1 });
  if (name === 'music') a.setMusicMood(opts.style ?? 'wander');
  a.start();
  if (name !== 'music') a.music = null;
  const amb = AMBIENT_SOUNDS[name];
  const what = opts.what ?? 'call';
  let fire: () => void;
  /** Your runebook held open, each tick `at` s into it. */
  let held: ((at: number) => void) | null = null;
  // A spell is spoken for as long as it takes, by someone seen at it.
  if (name === 'chant') fire = () => { const sheet = who.actor?.sheet; if (sheet) sheet.channel = { spell: opts.spell ?? 'fire', t: 0 }; a.onEvent(eventOf(name, st, opts), sim.state, me.id); };
  else if (events.includes(name)) fire = () => a.onEvent(eventOf(name, st, opts), sim.state, me.id);
  else if (name === 'voice') {
    if (!VOICES.includes(what) && !thingDef(CONTENT, who.def).speech) throw new Error(`voice what=${VOICES.join('|')}`);
    fire = () => a.say(who, what as 'call', 1);
  } else if (amb) fire = () => { const e = a.e; const out = a.pin(me.pos.x + amb.far[0], me.pos.y, me.z + 2); if (e && out) for (const p of amb.parts) playPart(e, out, p, e.now + (p.at ?? 0)); };
  else if (name === 'recentSpells' || name === 'bookMap') {
    const open = secs - 0.7;
    const book = (type: 'bookRaised' | 'bookShut'): void => a.onEvent(eventOf(type, st, {}), sim.state, me.id);
    const rows = [opts.spell?.split('+') ?? ['frost', 'nova'], ['fire', 'bolt']];
    fire = () => book('bookRaised');
    held = (at) => {
      if (at >= open && at < open + TICK) book('bookShut');
      const up = at >= 0 && at < open;
      if (name === 'recentSpells') return a.readPages(up ? { rows, known: CONTENT.runeOrder, pen: { x: 0, y: 0 }, over: null, shown: 0, since: at, picked: false } : null);
      a.readMap(up, Math.max(0, at - 1) * 1.6, 0);
    };
  } else if (name === 'fullMap') {
    const map = new MiniMap();
    const shut = secs - 3.6;
    let up = false;
    fire = () => undefined;
    held = (at) => {
      if (at < 0) return;
      map.open = at < shut;
      map.step(TICK, sim.state, me, me.pos.x, me.pos.y, me.z, me.z);
      const p = map.pour;
      if (!!p?.on !== up) a.onEvent(eventOf(up ? 'bookShut' : 'bookRaised', st, {}), sim.state, me.id);
      up = !!p?.on;
      a.pourMap(p, TICK);
    };
  } else if (live) fire = () => undefined;
  else throw new Error(`'${name}' makes no sound: an event, 'voice who= what=', 'music style=', 'world', or one of ${Object.keys(AMBIENT_SOUNDS).join(', ')}`);
  // The world's bed and its birds stay out of a single sound (its own bus stays open: thunder plays there).
  if (name !== 'world' && hid.ambience) hid.ambience.update = () => undefined;
  let broke: unknown;
  const ticks = Math.floor((secs + LEAD) / TICK);
  for (let i = 0; i < ticks; i++) {
    const t = i * TICK;
    const frame = (): void => {
      clock = t;
      const due = timers.filter((x) => x.at <= t);
      timers = timers.filter((x) => x.at > t);
      if (live) for (const x of due) x.run();
      if (name === 'world') {
        for (const ev of sim.step()) a.onEvent(ev, sim.state, me.id);
      }
      a.update(sim.state, sim.tiles, sim.matter, me, TICK);
      if (i === Math.round(LEAD / TICK)) fire();
      held?.(t - Math.round(LEAD / TICK) * TICK);
    };
    if (i === 0 || !live) frame();
    // A throw in here would leave the recording waiting for ever.
    else void off.suspend(t).then(() => { try { frame(); } catch (e) { broke ??= e; } void off.resume(); });
  }
  const buf = await off.startRendering();
  if (who !== me) sim.state.entities.delete(who.id);
  delete me.actor?.sheet.channel;
  if (broke) throw broke;
  const from = Math.round(LEAD * RATE);
  const both = new Int16Array((buf.length - from) * 2);
  // 16 bits, quarter scale: room for peaks over full.
  for (const c of [0, 1]) buf.getChannelData(c).subarray(from).forEach((v, i) => (both[i * 2 + c] = Math.max(-32768, Math.min(32767, v * 8192))));
  const bytes = new Uint8Array(both.buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}
(window as unknown as { hearIt: typeof play }).hearIt = play;
