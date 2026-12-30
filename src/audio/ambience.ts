// The ambient bed: wind, rain, fire, water and cave air that follow your surroundings, plus one-shots from ambientSounds.ts.
import type { Entity, ReadonlyTiles, SimState } from '../types';
import { CONTENT, airChill, isNight, rainAt, snowShare, soakAt, soundShare } from '../content';
import type { AudioEngine } from './engine';
import { AMBIENT_SOUNDS } from './ambientSounds';
import { playPart } from './sfx/part';
import type { AmbientNeed, AmbientSound } from './ambientSounds';
import { murmur, rnd, speak } from './sfx';
import { surroundings } from './surroundings';
import type { Caller } from './surroundings';
import { skyNearness } from '../sim/world/skylights';
import type { VoiceProfile } from './sfx';

/** Only its length is used: how many syllables of talk come over. */
const MUMBLE = ' '.repeat(60);

interface Layer {
  filter: BiquadFilterNode;
  gain: GainNode;
}

type LayerId = 'wind' | 'gust' | 'rain' | 'fire' | 'water' | 'leaves' | 'draft';

/** How the beds are steered: how often (they glide over half a second, so 10 times a second is plenty), and the gusts. */
const STEER = {
  every: 0.1,
  /** Each gust swells for 30% of its length and dies away for the rest; between them the air never falls fully still. */
  gust: { len: [2.5, 7] as const, peak: [0.5, 1] as const, gap: [0.3, 3] as const, rise: 0.3, calm: 0.3 },
  /** How far nearby fire leans toward its side (-1..1 of the stereo field) when it is all on one side of you. */
  firePan: 0.7,
  /** A downpour's level: the loudest bed, but your own steps and nearby voices still come through it. */
  rain: 0.11,
  /** Head under water: everything dulled to this (Hz), and the water's own rumble at this level. */
  /** Asleep: the night comes dulled to this (Hz) and its calls this much further apart. */
  asleep: { muffle: 1500, slow: 2.2 },
  /** Hushed: whatever is held in is held out too, dulled to this (Hz) by the share of hearing left. */
  hushed: 900,
  under: { muffle: 450, water: 0.14 },
  /** Under a roof in the rain: the hiss drops to `hiss` and darkens to `tone` Hz, and drops drum on the roof (`taps` a second at full rain, dull knocks of `tap` Hz, left, middle or right). */
  roof: { hiss: 0.35, tone: 500, taps: 14, level: 0.2, tap: [280, 800] as const, spread: 0.5 },
  /** Under rock: rain pouring down a skylight's shaft is heard out to this many metres from its rim. */
  shaft: 22,
};

/**
 * Surface sounds (wind, rain, leaves, birds) play only in a realm with open sky; the deep has its own
 * (cave air, drips, rumbles), so nothing from up top leaks underground and the other way round.
 */
export class Ambience {
  private layers: Record<LayerId, Layer>;
  private next = new Map<string, number>();
  private nextCrackle = 0;
  private nextCall = 12;
  private sampleTimer = 0;
  private steerTimer = 0;
  private gust = { start: 0, len: 1, peak: 0, next: 0 };
  private around: Record<AmbientNeed, number> = { trees: 0, grass: 0, water: 0, fire: 0, wind: 0, dry: 1, bare: 1, cold: 0, sand: 0, high: 0, built: 0, folk: 0 };
  private talkers: Entity[] = [];
  private nextTalk = 3;
  /** 0..1: how much snow swallows what is far off (gameAudio dulls it by this). */
  hush = 0;
  private slow = 1;
  private callers: Caller[] = [];
  private fireDir = { x: 0, y: 0, total: 0 };
  private firePan: StereoPannerNode;
  /** Where drops drum on a roof overhead: off to the left, straight above, off to the right. */
  private roofAt: AudioNode[];

  constructor(
    private e: AudioEngine,
    private at: (x: number, y: number, maxD: number) => AudioNode | null,
    private voiceOf: (ent: Entity) => VoiceProfile | null,
    private pin: (x: number, y: number, z: number) => AudioNode | null,
    private heard: (x: number, y: number, z: number) => number,
  ) {
    this.firePan = e.ctx.createStereoPanner();
    this.firePan.connect(e.amb);
    this.roofAt = [-STEER.roof.spread, 0, STEER.roof.spread].map((v) => {
      const p = e.ctx.createStereoPanner();
      p.pan.value = v;
      p.connect(e.amb);
      return p;
    });
    this.layers = {
      wind: e.layer('lowpass', 420, 0.6, e.amb, true),
      gust: e.layer('bandpass', 800, 1.1, e.amb, true),
      rain: e.layer('highpass', 1600, 0.4, e.amb, true),
      fire: e.layer('bandpass', 1100, 0.7, this.firePan),
      water: e.layer('lowpass', 520, 0.5, e.amb, true),
      leaves: e.layer('bandpass', 3200, 0.8, e.amb, true),
      draft: e.layer('bandpass', 180, 1.4, e.amb, true),
    };
  }

  update(state: SimState, tiles: ReadonlyTiles, me: Entity, dt: number): void {
    const e = this.e;
    const w = state.weather;
    const now = e.now;
    const sky = CONTENT.realms[state.realm]?.sky !== false;
    this.sampleTimer -= dt;
    if (this.sampleTimer <= 0) {
      this.sampleTimer = 0.5;
      const found = surroundings(state, tiles, me, this.voiceOf, this.heard);
      this.callers = found.callers;
      this.talkers = found.talkers;
      this.fireDir = found.fireDir;
      this.hush = sky ? found.hush * (1 - Math.min(1, e.room.now.enclosed)) : 0;
      this.around = { ...this.around, ...found.around };
    }
    const s = this.around;
    const wind = sky ? Math.hypot(w.wind.x, w.wind.y) : 0;
    // The sky's sounds fade with how shut in you are (a house, a barrow's hallway), so going below is never heard as a switch.
    const openness = sky ? 1 - Math.min(1, this.e.room.now.enclosed) : 0;
    this.steerTimer -= dt;
    if (this.steerTimer <= 0) {
      this.steerTimer = STEER.every;
      this.steer(state, tiles, me, now, sky, wind, openness);
    }
    if (s.fire > 0.05 && now > this.nextCrackle) {
      this.nextCrackle = now + rnd(0.06, 0.2) / Math.max(0.2, s.fire);
      e.burst(this.firePan, now, 0.02, 0.08 * Math.min(s.fire, CONTENT.rules.fire.audio.crackle), 'highpass', rnd(2000, 5000), { q: 1 });
    }
    const day = !isNight(CONTENT.rules.day, w);
    for (const [id, snd] of Object.entries(AMBIENT_SOUNDS)) this.maybe(id, snd, sky, day, now, openness, me);
    // People standing together some way off talk, too far for words: a street hums by day and falls quiet as its folk go to bed.
    if (now > this.nextTalk) {
      const who = this.talkers[Math.floor(Math.random() * this.talkers.length)];
      this.nextTalk = now + rnd(1.5, 5) / Math.max(1, Math.sqrt(this.talkers.length));
      const v = who && this.voiceOf(who);
      const out = v ? this.at(who.pos.x, who.pos.y, 45) : null;
      if (v && out) murmur(e, out, now, v, MUMBLE.slice(0, Math.floor(rnd(8, MUMBLE.length))), 0.5);
    }
    // Creatures out there call now and then in their own voices: hunters by night, shy things by day.
    if (now > this.nextCall) {
      const awake = this.callers.filter((c) => (c.voice.calls === 'night' ? !day : c.voice.calls === 'day' ? day : false));
      const c = awake[Math.floor(Math.random() * awake.length)];
      this.nextCall = now + (c ? rnd(14, 40) / Math.sqrt(awake.length) / c.voice.chatty : rnd(5, 10));
      const out = c ? this.at(c.x, c.y, 110) : null;
      if (c && out) speak(e, out, now, c.voice, 'call', c.voice.gesture === 'howl' ? 2.2 : 1.4);
    }
  }

  /** Steers the beds toward what is around you; they glide, so this runs a few times a second, not every frame. */
  private steer(state: SimState, tiles: ReadonlyTiles, me: Entity, now: number, sky: boolean, wind: number, openness: number): void {
    const L = this.layers;
    const s = this.around;
    const w = state.weather;
    const altitude = sky ? Math.max(0, Math.min(1, me.z / 160)) : 0;
    const set = (l: Layer, v: number, f?: number): void => {
      l.gain.gain.setTargetAtTime(Math.min(0.3, Math.max(0, v)), now, 0.5);
      if (f) l.filter.frequency.setTargetAtTime(f, now, 0.6);
    };
    set(L.wind, sky ? (0.025 + wind * 0.008 + altitude * 0.06) * openness : 0, 260 + wind * 50 + altitude * 300);
    const gusting = this.gusting(now);
    set(L.gust, ((wind > 3 ? (wind - 3) * 0.006 : 0) * gusting + altitude * 0.03 * gusting) * openness, 500 + gusting * 900);
    // Rain falls only under storm cells, and only up top; under a roof the hiss dulls and the drops drum overhead.
    // Under rock, rain is heard only near a skylight, pouring down its shaft, dulled until you stand in it.
    const R = STEER.roof;
    const near = sky ? 1 : skyNearness(state.seed, me.pos.x, me.pos.y, STEER.shaft);
    // Snow falls without a sound: only the rain's share of it hisses.
    const flakes = snowShare(airChill(tiles.heat(me.pos.x, me.pos.y), isNight(CONTENT.rules.day, w) ? 1 : 0));
    const pour = near > 0 ? rainAt(CONTENT.sky, w, me.pos.x, me.pos.y, me.z) * near * (1 - flakes) : 0;
    const covered = pour > 0 && !state.volume.openSky(me.pos.x, me.pos.y, me.z + 1);
    const roofed = sky && covered;
    const rain = pour * (covered ? R.hiss : 1);
    set(L.rain, rain * STEER.rain, covered ? R.tone : 1400 + rain * 1200);
    if (roofed) {
      for (let n = Math.floor(pour * R.taps * STEER.every + Math.random()); n > 0; n--) {
        const at = this.roofAt[Math.floor(Math.random() * this.roofAt.length)];
        this.e.burst(at, now + rnd(0, STEER.every), rnd(0.015, 0.04), R.level * pour * rnd(0.4, 1), 'bandpass', rnd(R.tap[0], R.tap[1]), { q: rnd(1.5, 3), attack: 0.002 });
      }
    }
    set(L.fire, s.fire * 0.16, 900 + s.fire * 600);
    const f = this.fireDir;
    const lean = f.total > 0 ? Math.hypot(f.x, f.y) / f.total : 0;
    const side = Math.sin(Math.atan2(f.y, f.x) - me.angle);
    this.firePan.pan.setTargetAtTime(Math.max(-1, Math.min(1, side * lean * STEER.firePan)), now, 0.15);
    // Head under water (as the view shows it): the world goes dull and far away, and the water closes round you.
    const wl = tiles.waterLevel(me.pos.x, me.pos.y);
    const eye = me.z + ((me.player?.downed ?? 0) > 0 ? CONTENT.viewFeel.eye.downed : CONTENT.viewFeel.eye.height);
    const under = tiles.ground(me.pos.x, me.pos.y) < wl && eye < wl ? Math.min(1, (wl - eye) * 2) : 0;
    const open = this.e.ctx.sampleRate / 2;
    const asleep = !!me.player?.rest;
    this.slow = asleep ? STEER.asleep.slow : 1;
    const dull = asleep ? Math.max(under, Math.log(STEER.asleep.muffle / open) / Math.log(STEER.under.muffle / open)) : under;
    const deaf = 1 - soundShare(CONTENT, me.status, 'ears');
    const shut = deaf > 0 ? Math.max(dull, (Math.log(STEER.hushed / open) / Math.log(STEER.under.muffle / open)) * Math.min(1, deaf + 0.3)) : dull;
    this.e.muffle.frequency.setTargetAtTime(open * Math.pow(STEER.under.muffle / open, shut), now, asleep ? 1.5 : 0.06);
    set(L.water, Math.max(s.water * 0.1, under * STEER.under.water), 520 - under * 260);
    // Leaves stir harder as each gust passes through them.
    set(L.leaves, sky ? s.trees * (0.01 + wind * 0.004) * (0.75 + 0.5 * gusting) * openness : 0);
    // The deep breathes: a slow, hollow draft through the halls.
    const breath = 0.5 + 0.5 * Math.sin(now * 0.13) * Math.sin(now * 0.051 + 2);
    set(L.draft, sky ? 0 : 0.02 + breath * 0.03, 140 + breath * 120);
    s.wind = Math.min(1, wind / 8);
    s.dry = 1 - Math.min(1, rain * 2 + (sky ? soakAt(w, me.pos.x, me.pos.y) * 0.5 : 0));
  }

  /** How hard the wind is gusting now, 0..1: gusts of their own length and strength at uneven gaps, never a repeating pattern. */
  private gusting(now: number): number {
    const g = this.gust;
    const G = STEER.gust;
    if (now >= g.next) {
      g.start = now;
      g.len = rnd(G.len[0], G.len[1]);
      g.peak = rnd(G.peak[0], G.peak[1]);
      g.next = now + g.len + rnd(G.gap[0], G.gap[1]);
    }
    const u = Math.min(1, (now - g.start) / g.len);
    const shape = u < G.rise ? Math.sin((u / G.rise) * Math.PI * 0.5) ** 2 : Math.cos(((u - G.rise) / (1 - G.rise)) * Math.PI * 0.5) ** 2;
    return Math.min(1, G.calm + (1 - G.calm) * g.peak * shape);
  }

  /** Plays a one-shot when it belongs here and now, and its time has come. */
  private maybe(id: string, snd: AmbientSound, sky: boolean, day: boolean, now: number, openness: number, me: Entity): void {
    if ((snd.where === 'sky') !== sky || (snd.where === 'sky' && openness < 0.4) || (snd.time === 'day' && !day) || (snd.time === 'night' && day) || (snd.wards && !snd.wards.includes(me.player?.ward?.name ?? ''))) return;
    let strength = 1.5;
    for (const [k, need] of Object.entries(snd.needs ?? {}) as [AmbientNeed, number][]) {
      const have = this.around[k];
      if (have < need) return;
      strength = Math.min(strength, have / Math.max(0.05, need));
    }
    for (const [k, most] of Object.entries(snd.below ?? {}) as [AmbientNeed, number][]) if (this.around[k] > most) return;
    const due = this.next.get(id);
    if (due === undefined) {
      this.next.set(id, now + rnd(snd.every[0], snd.every[1]) * Math.random());
      return;
    }
    if (now < due) return;
    this.next.set(id, now + (rnd(snd.every[0], snd.every[1]) * this.slow) / Math.max(0.5, Math.min(1.5, strength)));
    const dir = rnd(0, Math.PI * 2);
    const far = rnd(snd.far[0], snd.far[1]);
    // A spot out in the world, so the call stays there as you turn.
    const out = this.pin(me.pos.x + Math.cos(dir) * far, me.pos.y + Math.sin(dir) * far, me.z + (snd.where === 'sky' ? far * rnd(0, 0.3) : 0));
    if (out) for (const p of snd.parts) playPart(this.e, out, p, now + (p.at ?? 0));
  }
}
