// Virtual speakers round the head: a few still 3D (HRTF) panners that every placed sound is shared between, so turning moves gains, not ear filters
/** Rings of speakers: how high they sit (radians) and how many go round. Sounds in play are mostly level with the ear, so that ring is the finest. */
const RINGS = [
  { up: -0.87, n: 6 },
  { up: 0, n: 12 },
  { up: 0.87, n: 6 },
  { up: Math.PI / 2, n: 1 },
];
/** Between two speakers each gets its share to this power: lows add up in step and highs do not, and this keeps both within 2 dB. */
const BLEND = 0.7;
const AIM = {
  /** A share smaller than this is not worth a gain of its own. */
  least: 0.1,
  /** Seconds a held sound takes to glide between speakers. */
  glide: 0.02,
  /** Seconds after which a tap gliding to nothing is silent and let go. */
  rest: 0.25,
};

/** The speakers a direction falls between, and each one's share. */
export function shares(right: number, up: number, ahead: number): [number, number][] {
  const el = Math.atan2(up, Math.hypot(right, ahead));
  const turn = (Math.atan2(right, ahead) / (Math.PI * 2) + 1) % 1;
  const out: [number, number][] = [];
  const ring = (i: number, k: number): void => {
    const r = RINGS[i];
    if (!r || k <= 0) return;
    const first = RINGS.slice(0, i).reduce((s, q) => s + q.n, 0);
    const p = turn * r.n;
    const f = r.n > 1 ? p - Math.floor(p) : 0;
    for (const [j, w] of [[Math.floor(p), 1 - f], [Math.floor(p) + 1, f]] as const) {
      const g = k * Math.pow(w, BLEND);
      if (g >= AIM.least) out.push([first + (j % r.n), g]);
    }
  };
  let hi = RINGS.findIndex((r) => r.up >= el);
  if (hi < 0) hi = RINGS.length - 1;
  const lo = Math.max(0, hi - 1);
  const a = RINGS[lo]?.up ?? 0;
  const b = RINGS[hi]?.up ?? 0;
  const f = b > a ? Math.max(0, Math.min(1, (el - a) / (b - a))) : 1;
  if (lo !== hi) ring(lo, Math.pow(1 - f, BLEND));
  ring(hi, Math.pow(f, BLEND));
  return out;
}

export class Speakers {
  readonly inputs: PannerNode[] = [];

  constructor(readonly ctx: BaseAudioContext, out: AudioNode) {
    for (const r of RINGS) {
      for (let i = 0; i < r.n; i++) {
        const a = (i / r.n) * Math.PI * 2;
        const p = ctx.createPanner();
        p.panningModel = 'HRTF';
        p.rolloffFactor = 0;
        p.positionX.value = Math.sin(a) * Math.cos(r.up);
        p.positionY.value = Math.sin(r.up);
        p.positionZ.value = -Math.cos(a) * Math.cos(r.up);
        p.connect(out);
        this.inputs.push(p);
      }
    }
  }
}

/** Where one channel is heard from: its share into each speaker it lies between. */
export class Aim {
  private readonly taps = new Map<number, { gain: GainNode; offAt: number }>();

  constructor(private readonly speakers: Speakers, private readonly from: AudioNode) {}

  /** Points it; `glide` for a sound already ringing, else it is there at once. */
  to(right: number, up: number, ahead: number, now: number, glide: boolean): void {
    const want = new Map(shares(right, up, ahead));
    const set = (g: AudioParam, v: number): void => {
      if (glide) g.setTargetAtTime(v, now, AIM.glide);
      else g.setValueAtTime(v, now);
    };
    for (const [i, t] of this.taps) {
      if (want.has(i)) continue;
      if (t.offAt === Infinity) {
        set(t.gain.gain, 0);
        t.offAt = now + AIM.rest;
      } else if (now > t.offAt) {
        this.from.disconnect(t.gain);
        t.gain.disconnect();
        this.taps.delete(i);
      }
    }
    for (const [i, v] of want) {
      let t = this.taps.get(i);
      const s = this.speakers.inputs[i];
      if (!s) continue;
      if (!t) {
        t = { gain: this.speakers.ctx.createGain(), offAt: Infinity };
        t.gain.gain.value = 0;
        this.from.connect(t.gain);
        t.gain.connect(s);
        this.taps.set(i, t);
      }
      t.offAt = Infinity;
      set(t.gain.gain, v);
    }
  }
}
