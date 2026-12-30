// The surf's sounds, each wave where it breaks along the shore about you: the thump and roar as it goes over, the hiss of it running up the sand, the rattle as it drags back out
import type { Entity, ReadonlyTiles, SimState, Surf } from '../types';
import { TICK_RATE, isSea, surfNow, surfOpen, surfSize, surfWander, swellHeight } from '../types';
import { CONTENT, rainAt, skyOver } from '../content';
import type { GameAudio } from './gameAudio';
import { jit, rnd } from './sfx';

/** `ways` directions are looked along every `look` s for a shore, `step` m at a time out to `hear`; the nearest `spots` at least `apart` m from each other sound. */
const SURF = { hear: 90, look: 0.5, ways: 16, step: 3, spots: 3, apart: 22, crash: 0.2, hiss: 0.075, drag: 0.05 };

interface Spot {
  x: number;
  y: number;
  d: number;
  open: number;
  /** Beats this stretch of shore runs behind the sea's. */
  late: number;
}

export class SurfSounds {
  private lookIn = 0;
  private was = -1;
  private spots: Spot[] = [];

  update(a: GameAudio, state: SimState, tiles: ReadonlyTiles, me: Entity, dt: number): void {
    const e = a.e;
    if (!e || !skyOver(CONTENT, state.realm)) return;
    const S = CONTENT.rules.sea;
    const w = state.weather;
    this.lookIn -= dt;
    if (this.lookIn <= 0) {
      this.lookIn = SURF.look;
      this.look(tiles, me.pos.x, me.pos.y);
    }
    const s = surfNow(S.surf, swellHeight(S.swell, w.wind, rainAt(CONTENT.sky, w, me.pos.x, me.pos.y, 0)), state.tick / TICK_RATE);
    const was = this.was;
    this.was = s.beat;
    if (was < 0 || s.beat < was || s.beat - was > 0.5) return;
    for (const p of this.spots) {
      /** The wave that came to `on` beats past the shore's own since the last look, or null. */
      const now = (on: number): number | null => (Math.floor(s.beat - p.late + on) > Math.floor(was - p.late + on) ? Math.floor(s.beat - p.late + on) : null);
      this.wave(a, p, s, now(s.breaks / S.surf.length), now(0), now(-S.surf.rise));
    }
  }

  private wave(a: GameAudio, p: Spot, s: Surf, over: number | null, up: number | null, back: number | null): void {
    const k = over ?? up ?? back;
    const e = a.e;
    if (k === null || !e) return;
    const out = a.at(p.x, p.y, SURF.hear, 0.5);
    if (!out) return;
    const t = e.now;
    const big = Math.min(1.3, 0.25 + s.lift * 0.8) * surfSize(k) * p.open;
    if (over !== null) {
      const L = SURF.crash * big;
      if (s.lift > 0.35) e.burst(out, t, 0.5 + big * 0.5, L * 1.1, 'lowpass', jit(150, 0.15), { q: 1.2, attack: 0.05, to: 55 });
      e.burst(out, t, 1.6 + big, L * 0.8, 'lowpass', jit(900 + big * 700, 0.15), { q: 0.5, attack: 0.25 + big * 0.2, to: 260 });
      e.burst(out, t + 0.12, 1.2 + big, L * 0.35, 'bandpass', jit(2400, 0.15), { q: 0.5, attack: 0.3, to: 1300 });
    }
    if (up !== null) {
      const L = SURF.hiss * (0.35 + big);
      e.burst(out, t, 2.1, L, 'bandpass', jit(3200, 0.12), { q: 0.6, attack: 0.5, to: 5200 });
      e.burst(out, t, 1.3, L * 0.7, 'lowpass', jit(700, 0.15), { q: 0.6, attack: 0.3, to: 380 });
    }
    if (back !== null) {
      const L = SURF.drag * (0.3 + big);
      e.burst(out, t + 0.1, 2.6, L, 'bandpass', jit(4600, 0.12), { q: 0.8, attack: 0.9, to: 1700 });
      for (let i = 0; i < 7; i++) e.burst(out, t + rnd(0.3, 2.2), 0.03, L * rnd(0.3, 0.8), 'bandpass', rnd(1400, 3400), { q: 5 });
    }
  }

  /** The stretches of open shore nearest about a spot. */
  private look(tiles: ReadonlyTiles, x: number, y: number): void {
    this.spots.length = 0;
    if (Math.abs(tiles.ground(x, y)) > 40) return;
    const wet = isSea(tiles, x, y);
    const found: Spot[] = [];
    for (let i = 0; i < SURF.ways; i++) {
      const c = Math.cos((i / SURF.ways) * Math.PI * 2);
      const n = Math.sin((i / SURF.ways) * Math.PI * 2);
      for (let d = SURF.step; d <= SURF.hear; d += SURF.step) {
        const px = x + c * d;
        const py = y + n * d;
        if (!tiles.loaded(px, py)) break;
        if (isSea(tiles, px, py) === wet) continue;
        found.push({ x: px, y: py, d, open: 0, late: surfWander(px, py) });
        break;
      }
    }
    found.sort((a, b) => a.d - b.d);
    for (const p of found) {
      if (this.spots.length >= SURF.spots) break;
      if (this.spots.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < SURF.apart)) continue;
      p.open = surfOpen(tiles, CONTENT.rules.sea.surf, p.x, p.y);
      if (p.open > 0.05) this.spots.push(p);
    }
  }
}
