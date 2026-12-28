// Shared by the sound checks: the game's audio on an engine that writes each sound down instead of making it
import { GameAudio } from '../src/audio/gameAudio';
import type { AudioEngine } from '../src/audio/engine';

export interface Heard {
  freq: number;
  level: number;
  wet: boolean;
  dur: number;
}
let played: Heard[] = [];
const param = { setTargetAtTime: () => param, value: 0 };
const layer = { gain: { gain: param }, filter: { frequency: param } };
export const engine = {
  now: 0,
  sfx: {},
  amb: {},
  ctx: { currentTime: 0, sampleRate: 48000 },
  room: { points: () => [], now: { enclosed: 0 } },
  emitters: { take: () => ({}), hold: () => undefined },
  spatial: () => ({}),
  layer: () => layer,
  burst: (_o: unknown, _t: number, dur: number, level: number, _k: string, freq: number) => played.push({ freq, level, dur, wet: false }),
  tone: (_o: unknown, _w: string, freq: number, _t: number, dur: number, level: number) => played.push({ freq, level, dur, wet: true }),
};
export const audio = new GameAudio();
audio.e = engine as unknown as AudioEngine;
export const hear = (fn: () => void): Heard[] => {
  played = [];
  fn();
  return played;
};
