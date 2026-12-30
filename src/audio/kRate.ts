// Steered filters and pitches follow their automation once per 128-sample block instead of every sample: same glide, a fraction of the work.
/**
 * A biquad or oscillator whose params glide (setTargetAtTime, ramps) is recomputed per sample by default, which costs
 * several times a still one; per block (2.7 ms) sounds the same. Browsers without `automationRate` keep the default.
 */
export function kRate<T extends BiquadFilterNode | OscillatorNode>(n: T): T {
  const ps: AudioParam[] = 'Q' in n ? [n.frequency, n.Q, n.gain, n.detune] : [n.frequency, n.detune];
  for (const p of ps) {
    try {
      if ('automationRate' in p) p.automationRate = 'k-rate';
    } catch {
      // Some browsers refuse the change: the default still works, only slower.
    }
  }
  return n;
}
