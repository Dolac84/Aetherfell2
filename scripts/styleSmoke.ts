// Headless checks that every picture keeps the shared look: pixels per metre fit its size, and its painted light sits with the rest.
import { CONTENT } from '../src/content';
import { ArtBank, assemble } from '../src/render/entities/assembler';
import { itemCard } from '../src/render/entities/itemCard';
import { codeShade } from '../src/render/spriteInk';
import type { ArtDef } from '../src/types';
import { check, failures } from './smokeKit';

/** Pixels a metre a picture may use, by its largest side in metres (docs/RENDER-SPRITES.md "Pixel size"). */
function band(metres: number): [number, number] {
  if (metres < 1) return [12, 64]; // birds, chains, rungs, lamps: finer so they keep a few pixels
  if (metres <= 4) return [12, 24]; // what stands beside people: one pixel size
  return [3, 24]; // trees and far craft may go coarser
}

const off: string[] = [];
const means: [string, number][] = [];
for (const [id, def] of Object.entries(CONTENT.art) as [string, ArtDef][]) {
  if (id.startsWith('item.') || id.startsWith('worn.')) continue; // item pieces are fitted to their 40 px picture
  const asm = assemble(id, def, 0);
  const bank = new ArtBank(asm, 1, itemCard, true);
  let size = 0;
  let sum = 0;
  let n = 0;
  for (const dir of [0, 2, 4, 6]) {
    const s = bank.sprite('idle', 0, dir);
    size = Math.max(size, s.worldW, s.worldH);
    if (!s.code) continue;
    for (const c of s.code) if (c) { sum += codeShade(c); n++; }
  }
  const [lo, hi] = band(size);
  if (asm.ppm < lo || asm.ppm > hi) off.push(`${id} ${asm.ppm} px/m at ${size.toFixed(1)} m (wants ${lo}-${hi})`);
  if (n > 0) means.push([id, sum / n]);
}
check('every picture is painted at the pixel size of things its size', off.length === 0, `${off.length} off: ${off.slice(0, 6).join('; ')}`);

// The light pass lights every sprite the same way, so the light painted into each must sit near the others'.
const sorted = means.map(([, m]) => m).sort((a, b) => a - b);
const mid = sorted[Math.floor(sorted.length / 2)] ?? 1;
const odd = means.filter(([, m]) => m < mid * 0.8 || m > mid * 1.35).map(([id, m]) => `${id} ${(m / mid).toFixed(2)}x`);
check('no picture is painted much darker or brighter than the rest', odd.length === 0, `typical ${mid.toFixed(2)}; ${odd.join(', ')}`);

if (failures() > 0) throw new Error(`${failures()} style check(s) failed`);
