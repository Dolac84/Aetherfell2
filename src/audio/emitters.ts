import { kRate } from './kRate';
// Positioned sound outputs: a fixed pool of 3D channels (HRTF) shared by importance, each muffled by distance and walls.

/** Where a sound is and how it reaches the ear: metres in the listener's frame, `open` 0 walled off .. 1 clear, `prio` its weight. */
export interface Placement {
  right: number;
  up: number;
  ahead: number;
  open: number;
  prio: number;
  /** A sound heard from an opening also comes straight through the wall, low and quiet, from where it really is. */
  through?: { right: number; up: number; ahead: number; level: number };
  /** Where it is now in the listener's frame (it stays put in the world while you turn and walk); main spot, then the through spot. */
  follow?: () => readonly [Spot, Spot | null];
}

/** Metres right, up and ahead of the listener. */
export interface Spot {
  right: number;
  up: number;
  ahead: number;
}

const POOL = {
  /** Channels at most; each keeps its own panner so none is built per sound. An idle one costs nothing. */
  size: 72,
  /** Seconds a channel stays taken even if no note was scheduled into it. */
  minHold: 0.4,
  /** Channels built with the engine, before play: building one in the middle of a step can be felt. */
  ready: 16,
  /** Seconds an outplayed sound takes to fade when its channel is taken by a more important one. */
  steal: 0.06,
  /** A ringing sound gives way only to one that matters this many times more: a cut-off tail is worse than a whole quiet sound left out. */
  worth: 1.6,
  /** Loudness falls as 1 / (1 + d / falloff). */
  falloff: 7,
  /** Through a wall: what is left of the level, and the lowpass when fully shut off (Hz). */
  wallLevel: 0.1,
  wallTone: 380,
  /** Extra echo for a sound that only reaches you round walls (heard by its reflections). */
  wallEcho: 0.3,
  /** Seconds between re-aiming held channels as the listener moves. */
  followEvery: 0.05,
  /**
   * A held channel is re-aimed only once its direction has turned this far (radians, ~3 degrees) or its distance changed
   * by this fraction: every new direction makes the 3D panner blend two ear filters, which costs double while it lasts.
   */
  turn: 0.05,
  reach: 0.08,
};

interface Slot {
  lp: BiquadFilterNode;
  level: GainNode;
  panner: PannerNode;
  echo: GainNode;
  use: Use | null;
  /** Where the panner was last pointed (listener frame), so small moves can be skipped. */
  aimed: [number, number, number] | null;
}

interface Use {
  gain: GainNode;
  score: number;
  until: number;
  slot: Slot;
  twin?: Use;
  follow?: () => readonly [Spot, Spot | null];
}

export class Emitters {
  private readonly slots: Slot[] = [];
  private readonly uses = new WeakMap<AudioNode, Use>();
  /** Sounds dropped because every channel held something more important (console: gameMusic.sounds()). */
  dropped = 0;
  private followAt = 0;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    private readonly echoOut: AudioNode,
    /** Seconds the browser may already have rendered past its clock: fades start after them, or they would be skipped and click. */
    private readonly lead: number,
    /** The least a new sound must matter to be begun now; past it every part of it plays (engine.ts `floor`). */
    private readonly floor: () => number,
  ) {
    while (this.slots.length < POOL.ready) this.make();
  }

  /** A channel for one sound, or null when every channel holds something that matters more. */
  take(p: Placement): AudioNode | null {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const d = Math.hypot(p.right, p.up, p.ahead);
    const open = Math.max(0, Math.min(1, p.open));
    const level = (1 / (1 + d / POOL.falloff)) * (POOL.wallLevel + (1 - POOL.wallLevel) * open);
    const score = level * p.prio;
    const slot = score < this.floor() ? null : this.pick(now, score);
    if (!slot) {
      this.dropped++;
      return null;
    }
    const ringing = this.free(slot, now);
    const tone = Math.min(Math.max(600, 16000 / (1 + d / 10)), POOL.wallTone * Math.pow(18000 / POOL.wallTone, open * open));
    this.aim(slot, p, d, level, tone, Math.min(1, d / (d + 12) + (1 - open) * POOL.wallEcho), now, ringing);
    const gain = ctx.createGain();
    gain.connect(slot.lp);
    const use: Use = { gain, score, until: now + POOL.minHold, slot, follow: p.follow };
    slot.use = use;
    this.uses.set(gain, use);
    const th = p.through;
    if (th && th.level > 0.02) {
      const d2 = Math.hypot(th.right, th.up, th.ahead);
      const level2 = th.level / (1 + d2 / POOL.falloff);
      const twin = this.pick(now, level2 * p.prio);
      if (twin && twin !== slot) {
        const ringing2 = this.free(twin, now);
        const tap = ctx.createGain();
        gain.connect(tap);
        tap.connect(twin.lp);
        this.aim(twin, th, d2, level2, POOL.wallTone * (1 + 2 * th.level), POOL.wallEcho, now, ringing2);
        use.twin = { gain: tap, score: level2 * p.prio, until: use.until, slot: twin };
        twin.use = use.twin;
      }
    }
    return gain;
  }

  /** A note was scheduled into `dst` until `end`: its channel stays taken till then. */
  hold(dst: AudioNode, end: number): void {
    const u = this.uses.get(dst);
    if (u && end > u.until) u.until = end;
    if (u?.twin && end > u.twin.until) u.twin.until = end;
  }

  /** Clears a channel for a new sound: one still ringing gives way with a quick fade (true when it was ringing). */
  private free(slot: Slot, now: number): boolean {
    const old = slot.use;
    let ringing = false;
    if (old) {
      // A sound still ringing gives way with a quick fade, never a click.
      if (old.until > now) {
        ringing = true;
        old.gain.gain.setValueAtTime(1, now + this.lead);
        old.gain.gain.linearRampToValueAtTime(0, now + this.lead + POOL.steal);
      }
      const g = old.gain;
      setTimeout(() => g.disconnect(), Math.max(0, old.until + this.lead - now) * 1000 + 100);
    }
    return ringing;
  }

  /** Sets a channel's place, level, tone and echo; a channel taken from a sound still fading glides there, so the fade never jumps. */
  private aim(slot: Slot, p: Spot, d: number, level: number, tone: number, echo: number, now: number, glide = false): void {
    const set = (q: AudioParam, v: number): void => {
      if (glide) q.setTargetAtTime(v, now + this.lead, POOL.steal / 3);
      else q.setValueAtTime(v, now);
    };
    set(slot.lp.frequency, tone);
    set(slot.level.gain, level);
    set(slot.echo.gain, echo);
    slot.aimed = null;
    this.point(slot, p, d, now);
  }

  /** Points the panner; a step, not a glide: the HRTF panner blends between directions itself, and a glide would keep it blending. */
  private point(slot: Slot, p: Spot, d: number, now: number): void {
    // Right on top of the listener a direction means nothing: ease toward straight ahead.
    const near = Math.min(1, d / 1.5);
    const v: [number, number, number] = [p.right * near, p.up * near, -(p.ahead * near + (1 - near))];
    const a = slot.aimed;
    if (a) {
      const la = Math.hypot(a[0], a[1], a[2]);
      const lv = Math.hypot(v[0], v[1], v[2]);
      const cos = (a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) / Math.max(1e-6, la * lv);
      if (cos > Math.cos(POOL.turn) && Math.abs(lv - la) <= POOL.reach * la) return;
    }
    slot.aimed = v;
    slot.panner.positionX.setValueAtTime(v[0], now);
    slot.panner.positionY.setValueAtTime(v[1], now);
    slot.panner.positionZ.setValueAtTime(v[2], now);
  }

  /** Call every frame: sounds still playing keep their place in the world as the listener turns and walks. */
  follow(): void {
    const now = this.ctx.currentTime;
    if (now < this.followAt) return;
    this.followAt = now + POOL.followEvery;
    for (const s of this.slots) {
      const u = s.use;
      if (!u?.follow || u.until <= now) continue;
      const [main, through] = u.follow();
      this.point(s, main, Math.hypot(main.right, main.up, main.ahead), now);
      const tw = u.twin;
      if (tw && through && tw.slot.use === tw && tw.until > now) this.point(tw.slot, through, Math.hypot(through.right, through.up, through.ahead), now);
    }
  }

  /** Whether this output is a positioned sound, let in as a whole when it began. */
  has(dst: AudioNode): boolean {
    return this.uses.has(dst);
  }

  /** Channels holding a sound right now. */
  busy(): number {
    const now = this.ctx.currentTime;
    return this.slots.filter((s) => s.use !== null && s.use.until > now).length;
  }

  private pick(now: number, score: number): Slot | null {
    let worst: Slot | null = null;
    let worstScore = Infinity;
    for (const s of this.slots) {
      const u = s.use;
      if (!u || u.until <= now) return s;
      // A sound near its end is worth less than one just begun.
      const left = Math.max(0.25, Math.min(1, u.until - now));
      const v = u.score * left;
      if (v < worstScore) {
        worstScore = v;
        worst = s;
      }
    }
    if (this.slots.length < POOL.size) return this.make();
    return worst && worstScore * POOL.worth < score ? worst : null;
  }

  private make(): Slot {
    const ctx = this.ctx;
    const lp = kRate(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.Q.value = 0.5;
    const level = ctx.createGain();
    const panner = kRate(ctx.createPanner());
    panner.panningModel = 'HRTF';
    // Loudness by distance is ours (level), so the panner only places the sound.
    panner.rolloffFactor = 0;
    const echo = ctx.createGain();
    lp.connect(level);
    level.connect(panner);
    panner.connect(this.out);
    level.connect(echo);
    echo.connect(this.echoOut);
    const s: Slot = { lp, level, panner, echo, use: null, aimed: null };
    this.slots.push(s);
    return s;
  }
}
