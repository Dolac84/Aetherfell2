// Footfalls and landings on loose ground kick up its debris (dust, sand, snow, ash, grass bits; mud where wet) into the one particle system
import type { Entity, ReadonlyTiles, ReadonlyVolume, SimEvent, SimState } from '../../types';
import { CONTENT } from '../../content';
import { groundTile } from '../../content/matterStates';
import { FOOTFALL } from '../../content/particles';
import type { KindMote } from './particleKinds';

const F = FOOTFALL;

/** The material underfoot: the 3D floor a body stands on, else the ground tile. */
function underfoot(e: Entity, tiles: ReadonlyTiles, volume: ReadonlyVolume): string | undefined {
  const { x, y } = e.pos;
  const ground = tiles.ground(x, y);
  const fl = volume.floorBelow(x, y, e.z + 0.1);
  if (fl > ground + 0.05 && e.z - fl < 0.3) return CONTENT.tiles[volume.matAt(x, y, fl - 0.05)]?.material;
  return CONTENT.tiles[groundTile(tiles, x, y)]?.material;
}

/** A step or a landing of a body near the eye throws its ground's debris. */
export function footfall(out: { spawn(p: KindMote): void }, e: Extract<SimEvent, { type: 'footstep' | 'land' }>, state: SimState, tiles: ReadonlyTiles, camX: number, camY: number): void {
  const b = state.entities.get(e.entity);
  if (!b || b.dead || Math.hypot(b.pos.x - camX, b.pos.y - camY) > F.range) return;
  const m = CONTENT.materials[underfoot(b, tiles, state.volume) ?? ''];
  const deb = m?.debris;
  if (!deb || !m.kick) return;
  const vx = (b.pos.x - b.prev.x) * 20;
  const vy = (b.pos.y - b.prev.y) * 20;
  const speed = Math.hypot(vx, vy);
  const base = deb.amount * m.kick * F.step;
  const landing = e.type === 'land';
  if (landing && e.speed < F.land[0]) return;
  const n = Math.round(landing ? Math.min(base * F.land[2], (e.speed - F.land[0]) * F.land[1] * deb.amount * m.kick + base) : Math.max(F.least, base * Math.min(F.run, Math.max(1, speed / F.walk)) * (0.6 + Math.random() * 0.8)));
  const mud = deb.kind === 'dust' && tiles.wet(b.pos.x, b.pos.y) > F.wet;
  const kind = mud ? 'water' : deb.kind;
  const dim = mud ? F.mud : 1;
  const z = Math.max(tiles.ground(b.pos.x, b.pos.y), b.z) + 0.02;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * F.spread;
    // Torn from the very ground it lies on: only its lit and shaded sides tell it from there.
    const l = (Math.random() < 0.6 ? F.lit : F.shade) * (0.9 + Math.random() * 0.2) * dim;
    let mx: number;
    let my: number;
    if (landing) {
      // A low ring rolling out from under the feet.
      const s = (0.8 + e.speed * 0.25) * (0.6 + Math.random() * 0.6);
      mx = Math.cos(a) * s;
      my = Math.sin(a) * s;
    } else {
      mx = -vx * F.back * (0.5 + Math.random()) + Math.cos(a) * 0.3;
      my = -vy * F.back * (0.5 + Math.random()) + Math.sin(a) * 0.3;
    }
    out.spawn({
      kind, x: b.pos.x + Math.cos(a) * r, y: b.pos.y + Math.sin(a) * r, z, vx: mx, vy: my, vz: F.up[0] + Math.random() * (F.up[1] - F.up[0]) * (landing ? 0.7 : 1),
      life: 0.6 + Math.random() * 0.5, size: deb.size * (landing ? 1.9 : 1.7) * (0.8 + Math.random() * 0.5), r: Math.min(255, ((deb.colour >> 16) & 255) * l), g: Math.min(255, ((deb.colour >> 8) & 255) * l), b: Math.min(255, (deb.colour & 255) * l), glow: false,
    });
  }
}
