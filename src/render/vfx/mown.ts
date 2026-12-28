// Cut grass flying: when a blade, a blast or teeth take standing grass, its bits go up along the blow and drift down in the one particle system
import type { ReadonlyTiles, SimEvent, SimState } from '../../types';
import { BLADES, bladesOn } from '../../content/tallGrass';
import { turnAt, turnPhase, yearPhase } from '../../content/yearClock';
import type { KindMote } from './particleKinds';

const pick = ([a, b]: readonly [number, number]): number => a + Math.random() * (b - a);

export function mown(e: Extract<SimEvent, { type: 'tileBroken' }>, state: SimState, tiles: ReadonlyTiles, out: { spawn(p: KindMote): void }): void {
  const k = bladesOn(e.tile);
  if (!k?.hides) return;
  const who = e.by !== undefined ? state.entities.get(e.by) : undefined;
  const t = turnAt(k.turn, turnPhase(yearPhase(state.weather), 0.5));
  // Along the blade's sweep where someone swung it, else up and out.
  const side = who?.actor?.swing ? Math.sign(Math.cos(who.actor.swing.angle)) : 0;
  const ax = who ? Math.cos(who.angle) * 0.5 - Math.sin(who.angle) * side : 0;
  const ay = who ? Math.sin(who.angle) * 0.5 + Math.cos(who.angle) * side : 0;
  const b = BLADES.bits;
  for (let i = 0; i < b.count; i++) {
    const x = e.x + Math.random();
    const y = e.y + Math.random();
    const c = Math.random() < k.drier ? k.dry : k.colour;
    const l = 0.8 + Math.random() * 0.4;
    out.spawn({
      kind: 'leaf', x, y, z: tiles.ground(x, y) + 0.08 + Math.random() * k.tall[1] * 0.8,
      vx: (ax + (Math.random() - 0.5)) * b.along, vy: (ay + (Math.random() - 0.5)) * b.along, vz: Math.random() * b.up,
      life: pick(b.life), size: 1 / BLADES.texels, r: c[0] * t[0] * l, g: c[1] * t[1] * l, b: c[2] * t[2] * l, glow: false,
    });
  }
}
