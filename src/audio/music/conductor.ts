// The conductor: listens to the mood, picks the style that fits, plays it bar by bar and answers events on the beat.
// Notes are scheduled a little ahead on the audio clock. Each bar re-reads the mood: layers join/leave with energy,
// tempo glides with the mood dials (modulators.ts), styles change at phrase ends (urgent ones at once), and game
// events play cues (cues.ts, reactions.ts) on the music's grid in the current key.
import type { SimEvent } from '../../types';
import { Synth, noiseBuffer } from './synth';
import { MusicMixer } from './mixer';
import type { Channel } from './mixer';
import type { GameView } from './signals';
import { MoodTracker } from './signals';
import { STYLES, bestStyle, statusOf, styleScore } from './styles';
import type { LayerDef, MusicStatus, StyleId } from './styles';
import type { Section } from './composer';
import { compose, nextKind, placeTheme } from './composer';
import { MusicRng } from './theory';
import { Band } from './band';
import { PRIORITY } from './band';
import type { BarPlan, Beat } from './band';
import { barSec, localSec } from './beat';
import { Songbook } from './melody';
import { Arc, activeLayers, layerLevel } from './orchestra';
import { CuePlayer } from './cuePlayer';
import type { GridClock } from './cuePlayer';
import { reactionFor } from './reactions';
import { Company, arrival, cast, momentMoods } from './casting';
import { seatOf } from './levels';
import { CHAOS, TWISTS } from './chaos';
import { twist } from './twists';
import { dials } from './modulators';
import { Journey, bend, vibeEnergy, vibeSwell } from './vibes';
import type { VibeNow } from './vibes';
import { VIBE } from './vibesData';
import type { SectionKind } from './composer';
import type { StyleDef } from './styleTypes';

const LOOKAHEAD = 0.3;
const SAMPLE_EVERY = 0.5;

export class MusicEngine {
  readonly mood = new MoodTracker();
  private synth: Synth;
  private mixer: MusicMixer;
  private rng: MusicRng;
  private band: Band;
  private cues: CuePlayer;
  private seed: number;
  /** Each place's own tune in this world, made the first time it plays. */
  private themes = new Map<StyleId, { deg: number; len: number }[]>();
  private journey = new Journey();
  private company = new Company();
  /** The section after this one, written while this one's last bar plays. */
  private ahead: Section | null = null;
  private fx: Channel;
  /** Steps since this four-bar phrase began. */
  private phraseAt = 0;
  /** The lead leaves this phrase to the others. */
  private hush = false;
  private songbook = new Songbook();
  private arc = new Arc();
  private section: Section | null = null;
  private sectionCount = 0;
  private bar = 0;
  private step = 0;
  private nextStepAt = 0;
  /** The tempo actually playing: glides towards section tempo × mood dial. */
  private bpm = 90;
  private tempoDial = 1;
  private glide = 0.06;
  /** This bar's length in steps (now and then a bar stumbles short). */
  private barSteps = 16;
  private style: StyleId = 'wander';
  private styleBars = 0;
  private styleSince = 0;
  private pending: StyleId | null = null;
  private pendingVotes = 0;
  private forced: StyleId | null = null;
  private plan: BarPlan | null = null;
  /** The bar's plan once its second chord takes over, and the step where that happens. */
  private halfPlan: BarPlan | null = null;
  private halfStep = 8;
  private sampleTimer = 0;
  private level = 0.8;
  private started = false;
  private listener = { x: 0, y: 0 };
  private lastCue = '-';

  constructor(
    private ctx: BaseAudioContext,
    destination: AudioNode,
    seed = 1,
  ) {
    this.synth = new Synth(ctx, noiseBuffer(ctx, 2));
    this.mixer = new MusicMixer(ctx, destination);
    this.mixer.vol.gain.value = 0;
    this.rng = new MusicRng((seed * 2654435761) >>> 0);
    this.seed = seed;
    this.band = new Band(this.synth, this.rng);
    this.band.queue.held = true;
    const fx = this.fx = { input: this.mixer.fx, target: 1, echo: this.mixer.fx };
    this.cues = new CuePlayer(this.band, fx, this.mood, this.rng, (tone, level, t, secs) => this.mixer.sway(this.style, tone, level, t, secs));
  }

  /** A new world gets its own tunes. */
  setWorldSeed(seed: number): void {
    if (seed === this.seed) return;
    this.seed = seed;
    this.themes.clear();
  }

  private themeOf(style: StyleId): { deg: number; len: number }[] {
    let t = this.themes.get(style);
    if (!t) this.themes.set(style, (t = placeTheme(this.seed, style, STYLES[style])));
    return t;
  }

  /** 0..1 music volume. */
  setVolume(v: number): void {
    this.level = Math.max(0, Math.min(1, v));
    if (this.started) this.mixer.vol.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.3);
  }

  /** Lock music to one style (previews, debugging), or null to follow the game again. */
  force(style: StyleId | null): void {
    this.forced = style;
  }

  status(): MusicStatus {
    return statusOf(this.style, this.section, this.bpm, this.plan?.energy ?? 0, this.synth.active, this.lastCue);
  }

  onEvent(ev: SimEvent, localId: number | null): void {
    this.mood.impulse(ev, localId, this.listener);
    const near = (x: number, y: number, r: number): boolean => Math.hypot(x - this.listener.x, y - this.listener.y) < r;
    const id = reactionFor(ev, localId, near);
    if (id) this.cue(id);
  }

  /** Play a cue on the beat (also a console helper). False when unknown, cooling down or silent. */
  cue(id: string, at?: number): boolean {
    const beat = this.beat();
    if (!beat || !this.section) return false;
    const clock: GridClock = { now: this.ctx.currentTime, next: this.nextStepAt, step: this.step, stepDur: 15 / this.bpm, meter: barSec(this.section, this.bar).meter };
    const ok = this.cues.play(id, beat, clock, this.themeOf(this.style), at);
    if (ok) this.lastCue = id;
    return ok;
  }

  private beat(): Beat | null {
    const sec = this.section;
    const plan = this.plan;
    if (!sec || !plan) return null;
    const p = this.halfPlan && this.step >= this.halfStep ? this.halfPlan : plan;
    return { sec: localSec(barSec(sec, this.bar), p.chord), plan: p, bar: this.bar, step: this.step, at: this.phraseAt, next: this.ahead, channel: (i, l) => this.channelFor(i, l), quiet: (r, t) => this.cues.quiet(r, t), sway: (t) => this.cues.swayAt(t) };
  }

  /** Call every frame. `view` is null when there is no local player yet. */
  update(now: number, dt: number, view: GameView | null): void {
    this.synth.idle();
    if (view) {
      this.listener = { x: view.me.pos.x, y: view.me.pos.y };
      this.sampleTimer -= dt;
      if (this.sampleTimer <= 0) {
        this.sampleTimer = SAMPLE_EVERY;
        this.mood.sample(view);
      }
    }
    this.mood.update(dt);
    if (!this.started) {
      this.started = true;
      this.nextStepAt = now + 0.2;
      this.mixer.vol.gain.setValueAtTime(0, now);
      this.mixer.vol.gain.linearRampToValueAtTime(this.level, now + 3);
      this.style = this.forced ?? bestStyle(this.mood.current, this.mood.extra, this.style);
      this.beginStyle(this.style, now + 0.2, null);
    }
    // Tab was hidden or the machine stalled: skip ahead rather than play a pile-up.
    if (this.nextStepAt < now - 0.25) this.nextStepAt = now + 0.05;
    let guard = 0;
    while (this.nextStepAt < now + LOOKAHEAD && guard++ < 64) this.tick();
    // Writing the next section waits for a frame with no notes to write.
    if (guard === 0) this.prepare();
    this.band.queue.flush(now, dt * 2.5);
  }

  /** In a section's last bar the next one is written, and an arrival announces itself. */
  private prepare(): void {
    const sec = this.section;
    if (!sec || this.ahead || this.bar !== sec.bars - 1 || this.step < 1) return;
    this.ahead = this.writeNext(sec);
    this.band.ready(this.ahead, sec);
    const steps = barSec(sec, this.bar).meter.steps;
    const left = ((steps - this.step) * 15) / this.bpm;
    if (this.lands(this.ahead) && left > 0.5) this.band.play('swell', this.fx, this.nextStepAt, 60, left, 0.5 + this.rng.next() * 0.2, 0.9);
    // Somewhere too gentle for that, the arrival is only a glitter of small bells.
    else if (this.ahead.vibe?.def.arrive && this.ahead.vibe.part === 0 && STYLES[this.style].mood.some((m) => m === 'holy' || m === 'bright' || m === 'cold')) this.band.play('bellTree', this.fx, this.nextStepAt + left, 60, 2, 0.35, 0.4);
  }

  /** A section that arrives: the climb before it is over, in a place that can be that loud. */
  private lands(sec: Section): boolean {
    return sec.vibe?.def.arrive === true && sec.vibe.part === 0 && (STYLES[sec.style].reach?.[1] ?? 1) > 0.8;
  }

  private writeNext(prev: Section): Section {
    const own = STYLES[this.style];
    let kind = nextKind(this.rng, own, prev.kind, this.sectionCount + 1);
    if (kind === 'rest' && (this.journey.going || !this.rng.chance(VIBE.rest))) kind = 'main';
    let vibe: VibeNow | undefined;
    if (kind !== 'rest' && kind !== 'intro') {
      vibe = this.journey.next(this.rng, own, this.mood.current);
      if (vibe.id !== 'own') kind = vibe.def.lift ? 'lift' : 'main';
    }
    return this.write(this.style, own, kind, prev, this.sectionCount + 1, vibe);
  }

  private write(style: StyleId, own: StyleDef, kind: SectionKind, prev: Section | null, count: number, vibe?: VibeNow): Section {
    const def = this.company.seat(this.rng, style, vibe ? bend(own, vibe.id) : own, this.mood.current);
    return compose(this.rng, { style, def, kind, prev, theme: this.themeOf(style), mood: this.mood.current, songbook: this.songbook, arc: this.arc.at(this.rng, count, 0), vibe });
  }

  private beginStyle(style: StyleId, t: number, from: StyleId | null): void {
    const def = STYLES[style];
    const prev = this.section;
    const kind = def.urgent || !from ? 'main' : 'intro';
    this.arc.restart(this.rng, 0);
    this.journey.restart();
    this.ahead = null;
    // A fight answers at once and as itself; a calm place already playing goes straight into its first vibe.
    const vibe = def.urgent ? this.journey.enter(this.rng, 'own') : kind === 'main' ? this.journey.next(this.rng, def, this.mood.current) : undefined;
    const sec = this.write(style, def, kind, prev, 0, vibe);
    // What the last place had yet to say stays unsaid.
    this.band.queue.drop(t);
    if (from && from !== style) {
      this.mixer.setStyle(from, 0, STYLES[from].mix, t, def.urgent ? 0.8 : 5);
      // The new style's entrance cue wins; otherwise the old one says goodbye.
      const cue = def.enter ?? STYLES[from].leave;
      if (cue && prev && this.plan) this.cue(cue, t);
    }
    this.style = style;
    this.styleBars = 0;
    this.styleSince = t;
    this.sectionCount = 0;
    this.pending = null;
    this.pendingVotes = 0;
    this.band.voicings.clear();
    this.section = sec;
    this.bar = 0;
    this.step = 0;
    this.phraseAt = 0;
    this.nextStepAt = t;
    // Urgent styles snap to their tempo; calm changes glide over a couple of bars.
    this.glide = def.urgent ? 0.5 : 0.05;
    if (!from) this.bpm = sec.tempo * this.tempoDial;
    this.mixer.setStyle(style, def.mix.level, sec.def.mix, t, def.urgent ? 0.3 : 4);
    this.mixer.setTempo(this.bpm, t);
  }

  // --- Clock ---------------------------------------------------------------------------------

  private tick(): void {
    const sec = this.section;
    if (!sec) return;
    const t = this.nextStepAt;
    if (this.step === 0) this.barStart(t);
    else if (this.step === this.halfStep && this.halfPlan) this.halfStart(t);
    const cur = this.section ?? sec;
    const steps = barSec(cur, this.bar).meter.steps;
    // Rubato, ritardando and accelerando: the tempo share glides from this bar's mark to the next.
    const a = cur.tempoAt[this.bar] ?? 1;
    const target = cur.tempo * this.tempoDial * (a + ((cur.tempoAt[this.bar + 1] ?? a) - a) * (this.step / steps));
    this.bpm += (target - this.bpm) * this.glide;
    const stepDur = 15 / this.bpm;
    // Swing pushes off-beat sixteenths late.
    const swung = this.step % 2 === 1 ? t + stepDur * cur.def.swing : t;
    const beat = this.beat();
    if (beat) this.band.step(beat, swung, stepDur);
    this.step++;
    this.phraseAt++;
    this.nextStepAt += stepDur;
    if (this.step >= Math.min(this.barSteps, steps)) {
      this.step = 0;
      this.bar++;
      this.styleBars++;
    }
  }

  private barStart(t: number): void {
    let sec = this.section;
    if (!sec) return;
    if (this.styleBars > 0) this.glide = 0.05;
    // Does another style fit better now?
    const want = this.forced ?? bestStyle(this.mood.current, this.mood.extra, this.style);
    if (want !== this.style) {
      const def = STYLES[want];
      const cur = STYLES[this.style];
      const sc = styleScore(want, this.mood.current, this.mood.extra);
      const canLeave = this.styleBars >= cur.minBars || t - this.styleSince > 14 || def.urgent === true || this.forced !== null;
      if (def.urgent && (sc > 0.45 || this.forced !== null)) {
        this.beginStyle(want, t, this.style);
      } else if (canLeave) {
        if (this.pending === want) this.pendingVotes++;
        else {
          this.pending = want;
          this.pendingVotes = 1;
        }
        const phraseEnd = this.bar % 2 === 0 || sec.kind === 'rest';
        if ((this.pendingVotes >= 2 && phraseEnd) || this.forced !== null) this.beginStyle(want, t, this.style);
      }
    } else {
      this.pending = null;
      this.pendingVotes = 0;
    }
    sec = this.section;
    if (!sec) return;
    // The moment has turned into another: this vibe gives way at the end of its phrase.
    const outgrown = this.bar >= 4 && this.bar % 4 === 0 && this.bar < sec.bars && sec.vibe !== undefined && this.journey.outgrown(STYLES[this.style], this.mood.current);
    if (this.bar >= sec.bars || outgrown) {
      this.section = (outgrown ? null : this.ahead) ?? this.writeNext(sec);
      this.ahead = null;
      this.sectionCount++;
      this.bar = 0;
      if (this.lands(this.section)) this.band.play(arrival(this.rng, STYLES[this.style].mood, this.mood.current), this.fx, t, 60, 4, VIBE.crash * this.rng.range(0.8, 1.2), this.rng.chance(0.5) ? PRIORITY.melody : PRIORITY.bass);
      // Metric modulation: one pulse carries over exactly, so the new tempo lands at once.
      if (this.section.pivot) this.bpm = this.section.tempo * this.tempoDial;
    } else if (this.bar > 1 && sec.kind !== 'rest' && this.rng.chance(TWISTS.turn)) {
      // Mid-section the arrangement turns: fresh twists over the style's own core, marked by a small fill.
      this.section = twist(this.rng, { ...sec, def: sec.core }, true, momentMoods(this.mood.current));
      this.cue('turn', t);
    }
    sec = barSec(this.section ?? sec, this.bar);
    const def = sec.def;
    const m = this.mood.current;
    const dial = dials(m);
    this.tempoDial = dial.tempo;
    this.mixer.setTempo(this.bpm, t);
    let energy = 0.4;
    // The long arc lifts and lowers the music over several sections (`orchestraData.ts` ARC).
    const arc = this.arc.energy(this.rng, this.sectionCount, this.bar / Math.max(1, sec.bars));
    try { energy = Math.max(0, Math.min(1, def.energy(m) + dial.energy + arc)); } catch { energy = 0.4; }
    if (sec.kind === 'lift') energy = Math.min(1, energy + 0.18);
    // A vibe draws the energy along its own curve, as far as the place lets it, and the whole band swells and hushes with it.
    if (sec.vibe) energy = vibeEnergy(sec.vibe, STYLES[this.style], energy, this.bar / Math.max(1, sec.bars));
    const swell = vibeSwell(sec.vibe, sec.def, energy);
    this.mixer.setStyle(this.style, def.mix.level * swell.level, def.mix, t, 2);
    if (sec.kind === 'intro') energy = Math.min(energy, 0.2 + this.bar * 0.12);
    const active = activeLayers(sec, energy, this.bar, this.rng);
    if (this.bar % 4 === 0) {
      this.phraseAt = 0;
      this.hush = sec.vibe?.def.voice !== undefined && !this.rng.chance(sec.vibe.def.voice);
    }
    if (this.hush) def.layers.forEach((l, i) => { if (l.role === 'melody') active[i] = false; });
    def.layers.forEach((l, i) => this.mixer.setChannel(this.channelFor(i, l), active[i] ? layerLevel(sec, l) : 0, t));
    // The mood dials brighten or muffle the whole style (hurt, night, depth…).
    this.mixer.shade(this.style, Math.min(18000, def.mix.tone * dial.tone * swell.tone), t);

    const chord = sec.chordAt[this.bar] ?? { degree: 0, color: 'triad', bars: 1 };
    const phraseBar = this.bar % 4;
    const melodyRests = (phraseBar === 1 || phraseBar === 3) && this.rng.chance(def.melody.space * 0.5);
    const half = sec.halfAt[this.bar] ?? null;
    this.plan = { t, chord, energy, active, melodyRests, last: this.bar === sec.bars - 1, half, pedal: sec.pedalAt[this.bar] ?? null };
    this.halfPlan = half ? { ...this.plan, chord: half } : null;
    this.halfStep = sec.meter.beats[Math.floor(sec.meter.beats.length / 2)] ?? Math.floor(sec.meter.steps / 2);

    const barDur = (15 / this.bpm) * sec.meter.steps;
    const beat = this.beat();
    if (!beat) return;
    const startsChord = sec.chordStarts[this.bar] ?? this.bar === 0;
    def.layers.forEach((l, i) => {
      if (!active[i]) return;
      if (l.role === 'pad' && (startsChord || this.bar === 0)) this.band.pad(beat, i, l, chord, t, chord.bars * barDur, energy);
      // Drones follow the chords, and each chord may or may not bring one, so they swell in and fade out.
      if (l.role === 'drone' && (startsChord || this.bar === 0) && this.rng.chance(l.chance ?? 0.9)) this.band.drone(beat, i, l, chord, t, chord.bars * barDur, energy);
    });
    // A little chaos: a stray instrument, a tempo lurch, a bar that comes up short.
    const stepDur = 15 / this.bpm;
    const l0 = def.layers[0];
    if (l0 && this.rng.chance(CHAOS.rogue)) {
      const who = cast(this.rng, def.mood, { role: 'counter', lo: 64, hi: 81 }, momentMoods(m), def.layers.map((l) => l.instrument));
      if (who) this.band.rogue(beat, who, this.channelFor(0, l0), t, stepDur);
    }
    if (this.rng.chance(CHAOS.tempo)) this.bpm *= 1 + this.rng.range(-CHAOS.tempoBy, CHAOS.tempoBy);
    this.barSteps = sec.meter.steps - (this.rng.chance(CHAOS.shortBar) ? 1 + this.rng.int(2) : 0);
  }

  /** Halfway through a bar the second chord takes over: pads and drones move to it. */
  private halfStart(t: number): void {
    const sec = this.section;
    const plan = this.halfPlan;
    const beat = this.beat();
    if (!sec || !plan || !beat) return;
    const rest = (15 / this.bpm) * (sec.meter.steps - this.halfStep);
    sec.def.layers.forEach((l, i) => {
      if (!plan.active[i]) return;
      if (l.role === 'pad') this.band.pad(beat, i, l, plan.chord, t, rest, plan.energy);
      if (l.role === 'drone' && this.rng.chance(l.chance ?? 0.9)) this.band.drone(beat, i, l, plan.chord, t, rest, plan.energy);
    });
  }

  private channelFor(i: number, l: LayerDef): Channel {
    return this.mixer.channel(this.style, i, l.pan ?? seatOf(l.instrument), (l.echo ?? 0) * STYLES[this.style].mix.echo);
  }
}
