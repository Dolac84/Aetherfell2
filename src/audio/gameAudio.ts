// GameAudio class: reacts to sim events/state, owns ambience, steps, voices, spells, music hookup (C)
import { HandLag, Later } from '../handLag';
import { reachSounds } from './reachSounds';
import type { Entity, ItemId, MapPour, ReadonlyTiles, SimEvent, SimState, SpellPagesView, TileInfo, VoicedBeat, WeaponStats } from '../types';
import { CONTENT, soundShare, thingDef, weaponStats } from '../content';
import { AudioEngine } from './engine';
import { handled } from './handSounds';
import type { HandAct } from './handSounds';
import { SelfSounds } from './selfSounds';
import { Ambience } from './ambience';
import type { SoundWorld } from './acoustics';
import type { Spot } from './emitters';
import { hear } from './soundPaths';
import { MusicEngine, STYLE_IDS } from './music';
import type { MusicStatus, StyleId } from './music';
import { MOOD_CRIES, Recent, cry, moodCall, moodCry, fatigue, individual, personVoice, rnd, speak, speciesVoice, speech } from './sfx';
import type { MoodCry, PersonVoice, Struck } from './sfx';
import { asThing, asWall } from './struck';
import { GROUND_Z } from '../types/matter';
import type { SpokenLine, SpokenMarks, Utterance, VoiceProfile } from './sfx';
import { bodySounds } from './bodySounds';
import { warnSounds } from './warnSounds';
import { worldSounds } from './worldSounds';
import { WingSounds } from './wingSounds';
import { BeatSounds } from './beatSounds';
import { StrideSounds } from './strideSounds';
import { WorkSounds } from './workSounds';
import { CraftSounds } from './craftSounds';
import { HullSounds } from './hullSounds';
import { SurfSounds } from './surfSounds';
import { HeartSounds } from './heartSounds';
import { CastSounds } from './castSounds';
import { MagicSounds } from './magicSounds';
import { MapSounds, PourSounds } from './mapSounds';
import { PageSounds } from './pageSounds';
import { AirSounds } from './airSounds';
import { PoseSounds } from './poseSounds';
import { ThingSounds } from './thingSounds';

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

/** Gain staging: music sits under the effects so voices and small sounds always come through. */
const MASTER_TRIM = 1.6;
const MUSIC_TRIM = 0.4;

/** Under heavy snow a sound `far` metres off is shut away by `most`. */
const HUSH = { most: 0.65, far: 45 };

/** Seconds of a spoken line put into the engine ahead of the ear: enough to ride out a slow frame. */
const SING_AHEAD = 0.5;

/**
 * Sound for the whole game. Reacts to sim events (steps, swings, spells, doors, fire) with sounds
 * placed in stereo by where they happened, keeps an ambient bed that follows the surroundings
 * (wind, rain, fire, water, leaves, birds by day, crickets by night), and hands the score to the
 * procedural music engine in ./music, which reads the mood of the moment and composes as you play.
 *
 * Sound effects are built from the data of whatever makes them (./sfx): creature voices from the
 * creature's body, material and behaviour; spells from their runes' effects; strikes, breaks and
 * footsteps from materials. Every play is performed fresh, so nothing sounds the same twice.
 */
export class GameAudio {
  e: AudioEngine | null = null;
  private ambience: Ambience | null = null;
  listener = { x: 0, y: 0, angle: 0, z: 0 };
  music: MusicEngine | null = null;
  private musicSeed = -1;
  tiles: ReadonlyTiles | null = null;
  matter: SoundWorld | null = null;
  keyRoot = 0;
  recent = new Recent();
  /** The last line each speaker voiced: when it began (page clock, ms) and when each part was heard. */
  spoken = new Map<number, { start: number; marks: SpokenMarks }>();
  /** Lines being spoken now, by who (`mouth`): voiced a little ahead at a time. */
  private lines = new Map<string, { out: AudioNode; line: SpokenLine }>();
  foot = new Map<number, 0 | 1>();
  private sampleTimer = 0;
  private crafts = new CraftSounds();
  private hulls = new HullSounds();
  private surf = new SurfSounds();
  private hearts = new HeartSounds();
  private self = new SelfSounds();
  private wings = new WingSounds();
  private strides = new StrideSounds();
  private work = new WorkSounds();
  private beats = new BeatSounds();
  private magic = new MagicSounds();
  private pages = new PageSounds();
  private bookMap = new MapSounds();
  private pour = new PourSounds();
  private casts = new CastSounds();
  private air = new AirSounds();
  private poses = new PoseSounds();
  private stands = new ThingSounds();
  volume = 0.49;
  musicVolume = 0.64;
  /** 0..1 levels from the settings menu (applied on start and whenever they change). */
  private mix = { effects: 1, ambience: 1 };
  private mood: StyleId | null = null;
  /** 1 normally, 0 while faded out in the background. */
  private presence = 1;

  /** 0 while no world is seen (title page, cover): only music plays. Eases to 1 as the picture comes. */
  private heard = 0;

  /** Must be called from a user gesture (browser autoplay rules). */
  start(): void {
    if (this.e) {
      void this.e.ctx.resume();
      return;
    }
    try {
      this.e = new AudioEngine();
    } catch {
      return;
    }
    const e = this.e;
    e.master.gain.value = this.volume * MASTER_TRIM * this.presence;
    e.sfx.gain.value = this.mix.effects * this.heard;
    e.sfxEcho.gain.value = this.mix.effects * this.heard;
    e.amb.gain.value = 0.9 * this.mix.ambience * this.heard;
    this.ambience = new Ambience(e, (x, y, d) => this.at(x, y, d, undefined, 0.6), (o) => this.voiceOf(o), (x, y, z) => this.pin(x, y, z, 0.5), (x, y, z) => this.through(x, y, z));
    try {
      const musicOut = e.ctx.createGain();
      musicOut.gain.value = MUSIC_TRIM;
      musicOut.connect(e.master);
      this.music = new MusicEngine(e.ctx, musicOut);
      this.music.setVolume(this.musicVolume);
      this.music.force(this.mood);
      this.exposeConsole();
    } catch (err) {
      console.warn('[music] could not start; sound effects carry on without it.', err);
      this.music = null;
    }
  }

  /** Settings menu: every level 0..1. Safe to call before start(). */
  setMix(m: { master: number; music: number; effects: number; ambience: number }): void {
    // Sliders are heard on a curve (loudness is logarithmic): 50% is about a quarter of the level, 15% is near silent.
    const c = (v: number): number => Math.max(0, Math.min(1, v)) ** 2;
    this.volume = c(m.master);
    this.musicVolume = c(m.music);
    this.mix = { effects: c(m.effects), ambience: c(m.ambience) };
    this.music?.setVolume(this.musicVolume);
    this.applyLevels();
  }

  /** Settings menu: hold the music on one mood, or null to follow the game. */
  setMusicMood(style: string | null): void {
    this.mood = STYLE_IDS.find((s) => s === style) ?? null;
    this.music?.force(this.mood);
  }

  /** Fades everything out (false) or back in (true), e.g. when the window loses focus. */
  setPresent(present: boolean): void {
    this.presence = present ? 1 : 0;
    this.applyLevels();
  }

  /** The world's sounds rise with its picture (true) or hush under the cover (false). */
  setWorldHeard(on: boolean): void {
    if (this.heard === (on ? 1 : 0)) return;
    this.heard = on ? 1 : 0;
    this.applyLevels(on ? 0.4 : 0.05);
  }

  private applyLevels(ease = 0.05): void {
    const e = this.e;
    if (!e) return;
    const t = e.now;
    e.master.gain.setTargetAtTime(this.volume * MASTER_TRIM * this.presence, t, 0.15);
    e.sfx.gain.setTargetAtTime(this.mix.effects * this.heard, t, ease);
    e.sfxEcho.gain.setTargetAtTime(this.mix.effects * this.heard, t, ease);
    e.amb.gain.setTargetAtTime(0.9 * this.mix.ambience * this.heard, t, ease);
  }

  /** Console helpers: `gameMusic.status()`, `.play('battle')`, `.follow()`, `.feed('depth', 1, 30)`, `.cue('parry')`, `.volume(0.5)`, `.sounds()`. */
  private exposeConsole(): void {
    const m = this.music;
    if (!m || typeof window === 'undefined') return;
    const api = {
      status: (): MusicStatus => m.status(),
      styles: (): readonly StyleId[] => STYLE_IDS,
      play: (style: string): string => {
        const id = STYLE_IDS.find((s) => s === style);
        m.force(id ?? null);
        return id ? `playing ${id}` : `unknown style; try one of: ${STYLE_IDS.join(', ')}`;
      },
      follow: (): string => {
        m.force(null);
        return 'following the game';
      },
      feed: (name: string, value: number, seconds = 10): void => m.mood.feed(name, value, seconds),
      cue: (id: string): boolean => m.cue(id),
      mood: (): Record<string, number> => ({ ...m.mood.current }),
      sounds: (): { sources: number; channels: number; dropped: number; late: number; budget: number } => {
        const e = this.e;
        return e ? { sources: e.live, channels: e.emitters.busy(), dropped: e.emitters.dropped, ...e.strain } : { sources: 0, channels: 0, dropped: 0, late: 0, budget: 1 };
      },
      volume: (v: number): void => {
        this.musicVolume = v;
        m.setVolume(v);
      },
    };
    (window as unknown as { gameMusic: typeof api }).gameMusic = api;
  }

  /** Where a point is from the listener's head: metres right, up and ahead, and how far. No height = level with the listener. */
  where(x: number, y: number, z = this.listener.z): { right: number; up: number; ahead: number; d: number } {
    const dx = x - this.listener.x;
    const dy = y - this.listener.y;
    const flat = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx) - this.listener.angle;
    const up = z - this.listener.z;
    return { right: Math.sin(a) * flat, up, ahead: Math.cos(a) * flat, d: Math.hypot(flat, up) };
  }

  private fireSec = 0;
  private fireCount = 0;
  /** Fire one-shots (catching, dousing) share a few voices per second, whatever the size of the blaze. */
  fireShot(t: number): boolean {
    const sec = Math.floor(t);
    if (sec !== this.fireSec) {
      this.fireSec = sec;
      this.fireCount = 0;
    }
    return ++this.fireCount <= CONTENT.rules.fire.audio.oneShots;
  }

  /** 0..1 of a sound at a spot that comes through to the listener past any walls. */
  private through(x: number, y: number, z: number): number {
    const l = this.listener;
    if (!this.matter || !this.e) return 1;
    const h = hear(this.matter, l.x, l.y, l.z, x, y, z, this.e.room.points(), this.e.ctx.currentTime);
    return Math.max(h.gain, h.through);
  }

  /** Share of what is sounded now that gets out past a hush on whoever makes it. */
  dim = 1;

  /** How openly a sound `d` metres off carries: snow falling or lying swallows what is far. */
  private carry(d: number): number {
    return this.dim * (1 - (this.ambience?.hush ?? 0) * HUSH.most * Math.min(1, d / HUSH.far));
  }

  /** A positioned output for a sound at a world point, muffled by any walls on the way; `prio` weighs it when channels run short; it goes along with `on`. */
  at(x: number, y: number, maxD = 70, z?: number, prio = 1, on?: Entity): AudioNode | null {
    const e = this.e;
    if (!e) return null;
    const w = this.where(x, y, z);
    if (w.d > maxD) return null;
    const l = this.listener;
    // A sound with no height of its own sits on the ground where it is (the listener's height would bury it on a slope).
    const sz = z ?? this.tiles?.ground(x, y) ?? l.z;
    // The sound stays where it happened (or on what makes it) while you turn and walk.
    const lift = on && z !== undefined ? z - on.z : 0;
    const here = (): readonly [Spot, null] => [on ? this.where(on.pos.x, on.pos.y, z === undefined ? undefined : on.z + lift) : this.where(x, y, z), null];
    if (!this.matter || w.d <= 1.2) return e.spatial(w.right, w.up, w.ahead, this.carry(w.d), prio, here);
    const h = hear(this.matter, l.x, l.y, l.z, x, y, sz, e.room.points(), e.ctx.currentTime);
    if (h.gain >= 1) return e.spatial(w.right, w.up, w.ahead, this.carry(w.d), prio, here);
    if (!h.from || h.gain <= h.through) return e.spatial(w.right, w.up, w.ahead, h.through * this.dim, prio, here);
    // Heard from the opening it gets out by, as far away as the way it walks; its lows still come through the wall.
    const from = h.from;
    const o = this.where(from.x, from.y, from.z - 1.6);
    const k = h.way / Math.max(0.5, o.d);
    const out = (): readonly [Spot, Spot] => {
      const g = this.where(from.x, from.y, from.z - 1.6);
      return [{ right: g.right * k, up: g.up * k, ahead: g.ahead * k }, this.where(x, y, z)];
    };
    return e.emitters.take({ right: o.right * k, up: o.up * k, ahead: o.ahead * k, open: h.gain * this.carry(w.d), prio, through: { right: w.right, up: w.up, ahead: w.ahead, level: h.through * this.dim }, follow: out });
  }

  /** A positioned output for a sound with no walls in the way (far calls, birds overhead): it keeps its place in the world. */
  pin(x: number, y: number, z: number, prio = 1): AudioNode | null {
    const e = this.e;
    if (!e) return null;
    const w = this.where(x, y, z);
    return e.spatial(w.right, w.up, w.ahead, this.carry(w.d), prio, () => [this.where(x, y, z), null]);
  }

  /** Speaks a line through `out`; whatever this mouth was still saying breaks off. */
  speakLine(mouth: string, out: AudioNode, t: number, pv: PersonVoice, text: string): SpokenMarks {
    const e = this.e;
    if (!e) return [];
    const was = this.lines.get(mouth);
    if (was && was.line.end > t && was.out instanceof GainNode) was.out.gain.setTargetAtTime(0, t, 0.02);
    const line = speech(e, out, t, pv, text, 1);
    e.emitters.hold(out, line.end);
    line.sing(e.now + SING_AHEAD);
    this.lines.set(mouth, { out, line });
    return line.marks;
  }

  /** Takes the timing of the line this speaker just voiced, so its words can be shown as they are heard. */
  takeSpoken(id: number): { start: number; marks: SpokenMarks } | null {
    const s = this.spoken.get(id) ?? null;
    this.spoken.delete(id);
    return s;
  }

  /** This entity's own voice, or null if it has none. */
  voiceOf(ent: Entity | undefined): VoiceProfile | null {
    if (!ent) return null;
    const v = speciesVoice(CONTENT, ent.def, thingDef(CONTENT, ent.def));
    return v ? individual(v, ent.id) : null;
  }

  /** A person's speaking voice (things with `speech`), or null. */
  personOf(ent: Entity | undefined): PersonVoice | null {
    const sp = ent ? thingDef(CONTENT, ent.def).speech : undefined;
    return ent && sp ? personVoice(sp.voice, ent.id) : null;
  }

  /** A cry or call in the entity's own voice: a person's speaking voice, else its creature voice; `secs` a drawn breath lasts, `after` seconds from now. */
  say(ent: Entity | undefined, what: Utterance | VoicedBeat | MoodCry, level: number, maxD = 60, prio = 1.4, secs?: number, after = 0): void {
    const e = this.e;
    const pv = this.personOf(ent);
    const v = pv ? null : this.voiceOf(ent);
    if (!e || !ent || (!pv && !v)) return;
    const out = this.at(ent.pos.x, ent.pos.y, maxD, ent.z, prio, ent);
    if (!out) return;
    const n = this.recent.hit(`${what}:${ent.def}`, e.now, 0.8);
    const heat = this.music?.mood.current.combat ?? 0;
    const t = e.now + after + rnd(0, 0.04);
    const mood = MOOD_CRIES.find((m) => m === what);
    if (mood) {
      if (pv) moodCry(e, out, t, pv, mood, level * fatigue(n), heat, secs);
      else if (v) moodCall(e, out, t, v, mood, level * fatigue(n), heat, secs);
    } else if (pv) cry(e, out, t, pv, what === 'attack' ? 'effort' : (what as Exclude<typeof what, MoodCry | 'attack'>), level * fatigue(n), heat);
    else if (v && (what === 'call' || what === 'growl' || what === 'hurt' || what === 'death' || what === 'attack')) speak(e, out, t, v, what, level * fatigue(n), heat);
  }

  /** The weapon an entity strikes with: what it wields, or its natural one. */
  weaponOf(ent: Entity | undefined): WeaponStats | null {
    if (!ent) return null;
    return weaponStats(CONTENT, thingDef(CONTENT, ent.def), ent.actor?.weapon ?? null);
  }

  /** This thing as it sounds when struck. */
  thing(ent: Entity | undefined): Struck {
    return asThing(ent, this.matter);
  }

  /** The stuff of the world at a point, as it sounds when struck. */
  wall(x: number, y: number, z?: number, tile?: TileInfo): Struck {
    return asWall(tile ?? this.matter?.info(Math.floor(x), Math.floor(y), z === undefined ? GROUND_Z : Math.floor(z)) ?? this.tiles?.info(Math.floor(x), Math.floor(y)), this.matter, x, y, z);
  }

  /** Your own hands at work in a window: heard by you alone. */
  hands(act: HandAct, item?: ItemId): void {
    if (this.e) handled(this.e, act, item);
  }

  /** The runebook held open on the spells you cast lately (null: it is not). */
  readPages(v: SpellPagesView | null): void {
    this.pages.follow(this, v);
  }

  /** The full map on its way out of your runebook or back into it (null: it is not up). */
  pourMap(p: MapPour | null, dt: number): void {
    this.pour.follow(this, p, dt);
  }

  /** The small map over your open runebook, and where you look with it. */
  readMap(up: boolean, yaw: number, pitch: number): void {
    this.bookMap.follow(this, up, yaw, pitch);
  }

  onEvent(ev: SimEvent, state: SimState, localId: number | null): void {
    const e = this.e;
    if (!e) return;
    // What a hand brings about is heard when it gets there.
    const lag = this.reaches.of(ev, e.now);
    if (ev.type === 'handled') reachSounds(this, ev, state, localId, lag);
    else if (lag > 0) this.late.add(e.now + lag, ev);
    else this.hear(ev, state, localId);
  }
  private readonly reaches = new HandLag();
  private readonly late = new Later<SimEvent>();

  private hear(ev: SimEvent, state: SimState, localId: number | null): void {
    try {
      this.music?.onEvent(ev, localId);
    } catch {
      // Music must never break sound effects.
    }
    const maker = ev.type === 'footstep' || ev.type === 'swing' || ev.type === 'charge' || ev.type === 'mood' || ev.type === 'hit' || ev.type === 'death' || ev.type === 'land' || ev.type === 'jump' ? state.entities.get('entity' in ev ? ev.entity : ev.target) : undefined;
    this.dim = maker ? soundShare(CONTENT, maker.status, 'quiet') : 1;
    if (!warnSounds(this, ev, state, localId) && !bodySounds(this, ev, state, localId)) worldSounds(this, ev, state, localId);
    this.dim = 1;
    this.crafts.onEvent(this, ev);
    this.hulls.onEvent(this, ev);
    this.work.onEvent(this, ev, localId);
    this.hearts.onEvent(this, ev, localId);
    this.magic.onEvent(this, ev);
    this.casts.onEvent(this, ev, state, localId ?? -1);
    this.self.onEvent(this, ev, state, localId);
  }

  /** Called every frame: steer the ambient bed and schedule birds, crickets, howls and music. */
  update(state: SimState, tiles: ReadonlyTiles, matter: SoundWorld, me: Entity | null, dt: number): void {
    const e = this.e;
    const amb = this.ambience;
    if (!e || !amb) return;
    this.tiles = tiles;
    this.matter = matter;
    for (const ev of this.late.due(e.now)) this.hear(ev, state, me?.id ?? null);
    if (this.music) {
      try {
        if (state.seed !== this.musicSeed) {
          this.musicSeed = state.seed;
          this.music.setWorldSeed(state.seed);
        }
        this.music.update(e.now, dt, me ? { state, tiles, me } : null);
      } catch (err) {
        console.warn('[music] stopped after an error; sound effects carry on.', err);
        this.music = null;
      }
    }
    for (const [mouth, l] of this.lines) {
      l.line.sing(e.now + SING_AHEAD);
      if (l.line.end < e.now) this.lines.delete(mouth);
    }
    if (!me) return;
    this.listener = { x: me.pos.x, y: me.pos.y, angle: me.angle, z: me.z };
    this.sampleTimer -= dt;
    if (this.sampleTimer <= 0) {
      this.sampleTimer = 0.5;
      // Chimes and rune figures follow the key the score is in.
      const key = this.music ? NOTE_NAMES.indexOf(this.music.status().key) : -1;
      if (key >= 0) this.keyRoot = key;
    }
    e.tend();
    amb.update(state, tiles, me, dt);
    e.room.update(dt, me, matter, CONTENT.realms[state.realm]?.sky === false);
    this.crafts.update(this, state, me, dt);
    this.hulls.update(this, state, me, dt);
    if (this.tiles) this.surf.update(this, state, this.tiles, me, dt);
    this.hearts.update(this, state, me);
    this.wings.update(this, state, me, dt);
    this.strides.update(this, state, me, dt);
    this.self.update(this, me);
    this.work.update(this, state, me);
    this.beats.update(this, state, me);
    this.magic.update(this, state, me, dt);
    this.casts.update(this, state, me);
    this.air.update(this, state, me, dt);
    this.poses.update(this, state, me, dt);
    this.stands.update(this, state, me, dt);
  }
}
