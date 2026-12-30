// Vibe checks (no WebAudio): the same place keeps turning into something else, climbs really arrive, the world and the player steer it, voices answer each other, cross-rhythms lock, fills land, and no frame has to build a whole band.
import { check, failures } from './smokeKit';
import { MusicEngine } from '../src/audio/music';
import { compose, placeTheme } from '../src/audio/music/composer';
import type { Section } from '../src/audio/music/composer';
import { STYLES, STYLE_IDS } from '../src/audio/music/styles';
import type { StyleId } from '../src/audio/music/styles';
import { emptySignals } from '../src/audio/music/signals';
import type { MoodSignals, SignalName } from '../src/audio/music/signals';
import { VIBES } from '../src/audio/music/vibesData';
import type { VibeId } from '../src/audio/music/vibesData';
import { Journey, bend, vibeEnergy, vibeFit } from '../src/audio/music/vibes';
import { locks, percHit } from '../src/audio/music/rhythm';
import { MusicRng } from '../src/audio/music/theory';
import type { Synth } from '../src/audio/music/synth';
import type { NoteQueue } from '../src/audio/music/noteQueue';
import type { BarPlan } from '../src/audio/music/band';
import { Company, callIn, momentMoods } from '../src/audio/music/casting';
import { Players } from '../src/audio/music/players';
import { INSTRUMENTS } from '../src/audio/music/instruments';
import type { Instrument, Mood } from '../src/audio/music/instruments';

const IDS = Object.keys(VIBES) as VibeId[];
const mood = (o: Partial<MoodSignals> = {}): MoodSignals => ({ ...emptySignals(), ...o });

// --- The journey -------------------------------------------------------------------------------
function walk(style: StyleId, m: MoodSignals, sections: number, seed = 3): Map<VibeId, number> {
  const r = new MusicRng(seed);
  const j = new Journey();
  const seen = new Map<VibeId, number>();
  for (let k = 0; k < sections; k++) {
    const v = j.next(r, STYLES[style], m).id;
    seen.set(v, (seen.get(v) ?? 0) + 1);
  }
  return seen;
}
const calm = STYLE_IDS.filter((id) => !STYLES[id].urgent);
const few = calm.filter((id) => walk(id, mood(), 400).size < 10);
check('every calm place turns into ten vibes or more', few.length === 0, few.join(' '));
const stuck = STYLE_IDS.flatMap((id) => [...walk(id, mood(), 400)].filter(([, n]) => n > 220).map(([v]) => `${id}:${v}`));
check('no place settles into one vibe', stuck.length === 0, stuck.join(' '));
const wild = STYLE_IDS.flatMap((id) => [...walk(id, mood(), 400).keys()].filter((v) => STYLES[id].vibes?.[v] === 0).map((v) => `${id}:${v}`));
check('a place never takes a vibe it is written to refuse', wild.length === 0, wild.join(' '));
check('a fight never drifts off into quiet', IDS.every((v) => VIBES[v].urgent || vibeFit(v, STYLES.battle, mood()) === 0));

// --- The world and the player steer it -----------------------------------------------------------
const share = (style: StyleId, m: MoodSignals, vs: readonly VibeId[]): number => {
  const w = walk(style, m, 600);
  return vs.reduce((n, v) => n + (w.get(v) ?? 0), 0) / 600;
};
const STEERS: readonly [string, StyleId, SignalName, readonly VibeId[]][] = [
  ['standing still brings the drones', 'forest', 'still', ['drone', 'alone']],
  ['running gets it moving', 'wander', 'speed', ['pulse', 'march', 'gather', 'peak']],
  ['your own home rocks you', 'hearth', 'home', ['lull', 'hymn', 'talk']],
  ['a town that hates you sounds wrong', 'village', 'unwelcome', ['uneasy']],
  ['a town that loves you dances', 'village', 'welcome', ['dance', 'talk']],
  ['graves and loss leave one voice alone', 'moor', 'grief', ['alone', 'hymn']],
  ['sneaking puts it on edge', 'dungeon', 'sneaking', ['uneasy', 'pulse']],
  ['a wide view opens it out', 'steppe', 'vista', ['wide', 'surge']],
  ['a festival dances', 'village', 'revelry', ['dance']],
];
for (const [name, style, signal, vs] of STEERS) {
  const [off, on] = [share(style, mood(), vs), share(style, mood({ [signal]: 1 }), vs)];
  check(name, on > off * 1.25, `${off.toFixed(2)} -> ${on.toFixed(2)}`);
}

// --- Climbs arrive -------------------------------------------------------------------------------
{
  let climbs = 0, arrivals = 0, open = 0, sameKey = 0, last = 0;
  for (const style of calm) {
    const own = STYLES[style];
    const r = new MusicRng(11 + style.length);
    const j = new Journey();
    let prev: Section | null = null;
    for (let k = 0; k < 160; k++) {
      const vibe = j.next(r, own, mood());
      const sec: Section = compose(r, { style, def: bend(own, vibe.id), kind: vibe.def.lift ? 'lift' : 'main', prev, theme: [], mood: mood(), vibe });
      if (vibe.id === 'gather' && vibe.part === vibe.parts - 1) {
        last++;
        const end = sec.chordAt[sec.bars - 1];
        if (end && end.degree !== 0) open++;
      }
      if (prev?.vibe?.id === 'gather' && vibe.id !== 'gather') {
        climbs++;
        if (vibe.id === 'peak') arrivals++;
        if (vibe.id === 'peak' && sec.key === prev.key) sameKey++;
      }
      prev = sec;
    }
  }
  check('most climbs arrive, and a few slip away', arrivals / climbs > 0.75 && arrivals < climbs, `${arrivals}/${climbs}`);
  check('a climb ends hanging, never at home', open / last > 0.9, `${open}/${last}`);
  check('its arrival lands in the key it was leaning on', sameKey / arrivals > 0.95, `${sameKey}/${arrivals}`);
  const flat = calm.filter((id) => {
    const at = (v: VibeId, x: number): number => vibeEnergy({ id: v, def: VIBES[v], part: 0, parts: 1 }, STYLES[id], 0.4, x);
    return at('gather', 0.95) - at('gather', 0) < 0.3 || at('peak', 0) < at('gather', 0.95) || at('peak', 0) - at('drone', 0) < 0.45;
  });
  check('everywhere a climb grows, the arrival tops it, and a drone lies far below', flat.length === 0, flat.join(' '));
}

// --- Tunes, talk and rhythm ------------------------------------------------------------------------
{
  const tunes = STYLE_IDS.map((id) => JSON.stringify(placeTheme(1234, id, STYLES[id])));
  check('every place has a tune of its own', new Set(tunes).size === tunes.length);
  check('and another in another world', STYLE_IDS.every((id, k) => JSON.stringify(placeTheme(99, id, STYLES[id])) !== tunes[k]));

  const r = new MusicRng(5);
  const talks = new Set<string>();
  let woven = 0, drift = 0, locked = 0, fills = 0, stray = 0;
  for (const style of STYLE_IDS) for (const v of ['own', 'pulse', 'talk', 'gather', 'dance'] as const) for (let k = 0; k < 6; k++) {
    const sec = compose(r, { style, def: bend(STYLES[style], v), kind: 'main', prev: null, theme: [], mood: mood(), vibe: { id: v, def: VIBES[v], part: 0, parts: 1 } });
    if (sec.talk) talks.add(sec.talk.id);
    const rh = sec.rhythm;
    if (!rh) continue;
    if (rh.weave.size) woven++;
    const on = sec.def.layers.map(() => true);
    const quiet = { ...rh, fills: rh.fills.map(() => null) };
    for (const [i, w] of rh.weave) {
      if (!w.hits) continue;
      const line = (bar: number, at: number): string => Array.from({ length: sec.meter.steps }, (_, s) => percHit(quiet, sec.drums.get(i), i, bar, sec.bars, s, sec.meter.steps, at + s, 0.8, on)).join();
      if (line(0, 0) !== line(1, sec.meter.steps)) drift++;
      if (sec.bars >= 8 && line(3, 0) === line(3, 7)) locked++;
    }
    rh.fills.forEach((f, bar) => { if (f) { fills++; if (!locks(bar, sec.bars)) stray++; } });
  }
  check('second voices talk in all six ways', talks.size === 6, [...talks].join(' '));
  check('cross-rhythms drift against the bar and come together at the phrase end', woven > 100 && drift > 40 && locked > 40, `${woven} ${drift} ${locked}`);
  check('fills mostly mark phrase ends', fills > 200 && stray / fills < 0.35, `${stray}/${fills}`);
}

// --- Guests and players -----------------------------------------------------------------------------
{
  const r = new MusicRng(21);
  const guests = (style: StyleId, v: VibeId, m: MoodSignals) => callIn(r, STYLES[style], VIBES[v].calls, m).layers.slice(STYLES[style].layers.length);
  const off = new Set<string>(), who = new Set<string>();
  for (const style of STYLE_IDS) for (const v of IDS) for (let k = 0; k < 12; k++) for (const g of guests(style, v, mood())) {
    const i: Instrument = INSTRUMENTS[g.instrument];
    if (!i.parts.includes(g.role) || (i.kind === 'tone' && (g.lo < i.range[0] - 12 || g.hi > i.range[1] + 12))) off.add(`${style}:${v}:${g.instrument}`);
    if (style === 'village' && v === 'peak') who.add(g.instrument);
  }
  check('guests only take parts they can play', off.size === 0, [...off].slice(0, 5).join(' '));
  check('one place swells with different people each time', who.size >= 5, [...who].join(' '));
  const lean = (style: StyleId, x: Mood, m: MoodSignals): number => {
    let n = 0, all = 0;
    for (const v of IDS) for (let k = 0; k < 60; k++) for (const g of guests(style, v, m)) { all++; if (INSTRUMENTS[g.instrument].mood.includes(x)) n++; }
    return n / Math.max(1, all);
  };
  const [plain, snowy] = [lean('wander', 'cold', mood()), lean('wander', 'cold', mood({ winter: 1, snow: 1 }))];
  check('winter brings the cold voices in', snowy > plain * 1.3, `${plain.toFixed(2)} -> ${snowy.toFixed(2)}`);
  check('a new moment asks for nobody in particular', Object.keys(momentMoods(mood())).length === 0);

  const misfits: string[] = [];
  for (const style of STYLE_IDS) for (const l of STYLES[style].layers) for (const o of l.or ?? []) {
    const i: Instrument = INSTRUMENTS[o];
    if (!i.parts.includes(l.role) || (i.kind === 'tone' && Math.min(l.hi, i.range[1]) - Math.max(l.lo, i.range[0]) < 12)) misfits.push(`${style}: ${o} for ${l.instrument}`);
  }
  check('every stand-in can play the part and reach its notes', misfits.length === 0, misfits.join('; '));
  const company = new Company();
  const own = STYLES.village, lead = own.layers.findIndex((l) => l.role === 'melody');
  const leads = new Set<string>();
  let kept = 0, was = '', same = true, twins = 0;
  for (let k = 0; k < 200; k++) {
    const { layers } = company.seat(r, 'village', own, mood());
    const now = layers[lead]?.instrument ?? '';
    same &&= layers.length === own.layers.length && layers.every((l, i) => l.role === own.layers[i]?.role);
    if (new Set(layers.map((l) => l.instrument)).size < new Set(own.layers.map((l) => l.instrument)).size) twins++;
    if (now === was) kept++;
    leads.add((was = now));
  }
  check('a place keeps its shape while its tune changes hands, and each player stays a while', same && leads.size >= 3 && kept > 90 && kept < 185, `${[...leads].join(' ')}, kept ${kept}/199`);
  check('nobody plays two parts at once', twins === 0, `${twins}`);

  const sec = compose(r, { style: 'forest', def: STYLES.forest, kind: 'main', prev: null, theme: [], mood: mood() });
  const p = new Players();
  let touched = 0, joined = 0;
  for (let k = 0; k < 400; k++) {
    const a = p.shape('flute', 0, sec, k % 8, k * 0.5 + Math.floor(k / 8) * 1.5, 72 + (k * 5) % 7, 0.5, 0.5, r);
    if (a && Object.keys(a).length) { touched++; if (k % 8 === 0 && a.legato) joined++; }
  }
  check('a line is played, not typed: touches on many notes, never on all', touched > 60 && touched < 400, `${touched}/400`);
  check('nobody joins notes across a breath', joined === 0, `${joined}`);
}

// --- The whole thing running ---------------------------------------------------------------------
{
  const ctx = fakeCtx();
  const m = new MusicEngine(ctx as unknown as BaseAudioContext, ctx.node as AudioNode, 7);
  const inner = m as unknown as { synth: Synth; band: { queue: NoteQueue }; section: Section | null; plan: BarPlan | null };
  let built = 0, late = 0, most = 0;
  inner.synth.allow = () => true;
  inner.synth.note = (_p, _to, n) => { built++; if (n.t < ctx.currentTime) late++; };
  const run = (secs: number, feed: Partial<Record<SignalName, number>>, each?: () => void): void => {
    for (const end = ctx.currentTime + secs; ctx.currentTime < end; ctx.currentTime += 1 / 60) {
      for (const [k, v] of Object.entries(feed) as [SignalName, number][]) m.mood.feed(k, v, 1);
      const was = built;
      m.update(ctx.currentTime, 1 / 60, null);
      most = Math.max(most, built - was);
      each?.();
    }
  };
  m.setVolume(0.6);
  m.force('forest');
  const seen = new Set<string>();
  let lo = 1, hi = 0;
  run(900, { forest: 1 }, () => {
    if (inner.section?.vibe) seen.add(inner.section.vibe.id);
    if (inner.plan) { lo = Math.min(lo, inner.plan.energy); hi = Math.max(hi, inner.plan.energy); }
  });
  check('a quarter of an hour in one wood passes through six vibes or more', seen.size >= 6, [...seen].join(' '));
  check('and runs from near stillness to a full swell', lo < 0.2 && hi > 0.7, `${lo.toFixed(2)} ${hi.toFixed(2)}`);
  check('no note is ever built late', built > 500 && late === 0, `${late}/${built}`);
  m.force('battle');
  let wait = 0;
  run(8, { combat: 1, danger: 1 }, () => { if (inner.section?.style !== 'battle') wait += 1 / 60; });
  check('a fight still cuts straight in', wait < 3.5, `${wait.toFixed(1)} s`);
}

/** Just enough of an audio context to run the conductor: every node is one node that takes anything. */
function fakeCtx(): { currentTime: number; node: unknown } {
  const node: unknown = new Proxy(function () { /* any node, any method */ }, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : node), set: () => true, apply: () => node });
  const own: Record<string | symbol, unknown> = {
    currentTime: 0, sampleRate: 48000, node,
    createBuffer: (_c: number, n: number) => ({ length: n, sampleRate: 48000, duration: n / 48000, getChannelData: () => new Float32Array(n), copyToChannel: () => undefined }),
  };
  return new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => node) }) as unknown as { currentTime: number; node: unknown };
}

if (failures()) throw new Error(`${failures()} vibe check(s) failed`);
