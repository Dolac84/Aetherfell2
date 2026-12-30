// Leaves off trees and bushes into the one particle system: a shower from the crown when one is struck, and a slow fall in the wind
import type { ReadonlyTiles, SimEvent, WeatherState } from '../../types';
import { CONTENT } from '../../content';
import { LEAVES as L } from '../../content/leaves';
import { seasonWarmth, turnAt, turnPhase, yearPhase } from '../../content/yearClock';
import type { KindMote } from './particleKinds';

type Sink = { spawn(p: KindMote): void };

/** A tile's leaves as the year has them: their colour, the share left on it, and how fast they are coming off (share of all in `shedOver`). */
function leavesNow(sprite: string | null | undefined, colour: number, land: number, w: WeatherState): { colour: number; keep: number; shed: number } {
  const id = Object.values(CONTENT.art[sprite ?? '']?.turns ?? {})[0];
  if (!id) return { colour, keep: 1, shed: 0 };
  const p = turnPhase(yearPhase(w), land);
  const t = turnAt(id, p);
  const c = (s: number, k: number): number => Math.min(255, Math.round(((colour >> s) & 255) * k)) << s;
  return { colour: c(16, t[0]) | c(8, t[1]) | c(0, t[2]), keep: t[3], shed: Math.max(0, t[3] - turnAt(id, p + L.shedOver)[3]) };
}

function leaf(out: Sink, colour: number, x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
  const l = 1 + (Math.random() * 2 - 1) * L.shade;
  out.spawn({
    kind: 'leaf', x, y, z, vx, vy, vz, life: L.life[0] + Math.random() * (L.life[1] - L.life[0]), size: L.size,
    r: ((colour >> 16) & 255) * l, g: ((colour >> 8) & 255) * l, b: (colour & 255) * l, glow: false,
  });
}

/** A point in the crown of the tree standing on tile (tx, ty). */
function inCrown(out: Sink, colour: number, tiles: ReadonlyTiles, tx: number, ty: number, h: number, push: number, from: { x: number; y: number }): void {
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * h * L.wide;
  const x = tx + 0.5 + Math.cos(a) * r;
  const y = ty + 0.5 + Math.sin(a) * r;
  const z = tiles.ground(tx + 0.5, ty + 0.5) + h * (L.crown + Math.random() * (1 - L.crown));
  const dx = x - from.x;
  const dy = y - from.y;
  const d = Math.hypot(dx, dy) || 1;
  leaf(out, colour, x, y, z, (dx / d) * push * Math.random(), (dy / d) * push * Math.random(), -Math.random() * push * 0.5);
}

/** A blow on a leafy tile shakes leaves out of its crown, away from where it was struck. */
export function shakeLeaves(out: Sink, e: Extract<SimEvent, { type: 'strike' }>, tiles: ReadonlyTiles, w: WeatherState): void {
  const t = CONTENT.tiles[e.tile];
  if (t?.leaf === undefined || t.height <= 0) return;
  const tx = Math.floor(e.x);
  const ty = Math.floor(e.y);
  const l = leavesNow(t.sprite, t.leaf, tiles.heat(tx, ty) - seasonWarmth(w), w);
  const n = Math.round(L.struck * (0.5 + e.power) * l.keep);
  for (let i = 0; i < n; i++) inCrown(out, l.colour, tiles, tx, ty, t.height, 0.6 + e.power, e);
}

/** Now and then a leaf comes loose from a tree or bush near the eye, more in a strong wind and most of all in autumn; none once it is bare. */
export function dropLeaves(out: Sink, tiles: ReadonlyTiles, w: WeatherState, camX: number, camY: number, dt: number): void {
  const wind = w.wind;
  const looks = Math.floor(L.looks * dt + Math.random());
  const k = L.still + (L.windy - L.still) * Math.min(1, Math.hypot(wind.x, wind.y) / L.full);
  for (let i = 0; i < looks; i++) {
    const tx = Math.floor(camX + (Math.random() * 2 - 1) * L.reach);
    const ty = Math.floor(camY + (Math.random() * 2 - 1) * L.reach);
    const t = tiles.info(tx, ty);
    if (t.leaf === undefined || t.height <= 0) continue;
    const l = leavesNow(t.sprite, t.leaf, tiles.heat(tx, ty) - seasonWarmth(w), w);
    if (Math.random() > (k * l.keep + L.shed * l.shed) * (t.leafy ?? 1)) continue;
    inCrown(out, l.colour, tiles, tx, ty, t.height, 0.2, { x: tx + 0.5, y: ty + 0.5 });
  }
}
