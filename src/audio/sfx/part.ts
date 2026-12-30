// Plays one voice of a sound given as data (AmbientPart): a tone or a noise burst, repeated and drifting as its row says
import type { AmbientPart } from '../ambientSounds';
import type { AudioEngine } from '../engine';
import { jit, rnd } from './vary';

/** `pitch`: this one's own, beside others of its kind. `force`: how hard it is driven (1 as written): louder, higher, more of it. */
export interface PartOpts {
  pitch?: number;
  force?: number;
}

export function playPart(e: AudioEngine, out: AudioNode, p: AmbientPart, t0: number, o: PartOpts = {}): void {
  const n = p.count ? Math.round(rnd(p.count[0], p.count[1]) * (o.force ?? 1) ** 0.5) : 1;
  const force = o.force ?? 1;
  let f = rnd(p.freq[0], p.freq[1]) * (o.pitch ?? 1) * force ** 0.25;
  const same = p.freq[0] === p.freq[1];
  let t = t0;
  for (let i = 0; i < n; i++) {
    // Each repeat has its own weight and length, and a pitch that is not a held note never lands twice in one place.
    const level = p.level * force * jit(1, 0.25);
    const dur = p.dur * jit(1, 0.15);
    const g = same ? f : f * jit(1, 0.03);
    if (p.wave) {
      e.tone(out, p.wave, g, t, dur, level, {
        from: p.from ? g * p.from : undefined,
        glide: p.glide,
        to: p.to ? g * p.to : undefined,
        vibrato: p.vibrato,
        vibratoRate: p.vibratoRate && jit(p.vibratoRate, 0.1),
        tremolo: p.tremolo,
        tremoloRate: p.tremoloRate && jit(p.tremoloRate, 0.1),
        band: p.band ? { freq: p.band, q: p.q ?? 2 } : undefined,
        attack: p.attack,
        hold: p.hold,
      });
    } else if (p.noise) {
      e.burst(out, t, dur, level, p.noise, g, { q: p.q, to: p.to ? g * p.to : undefined, attack: p.attack, hold: p.hold });
    }
    f *= p.drift ?? 1;
    t += (p.gap ?? 0) * rnd(0.85, 1.15);
  }
}
