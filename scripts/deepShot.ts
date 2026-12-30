// Draws the creatures and growths of the dark (content/deepArt.ts) into a PNG sheet (SHOT=/some/dir): a row each, turned round standing and then walking
import { CONTENT } from '../src/content';
import { ArtSprites } from '../src/render/entities/artSprites';
import { artPaintBudget } from '../src/render/entities/assembler';
import type { ArtDef, ReadonlyTiles } from '../src/types';
import { spawner, world } from './smokeKit';
import { png } from './shotPng';

declare const process: { env: Record<string, string | undefined> };
const fsName = 'node:fs';
const fs = (await import(/* @vite-ignore */ fsName)) as { writeFileSync(path: string, data: Uint8Array): void; mkdirSync(path: string, o: { recursive: boolean }): void };
const { sim, me } = world();
const { spawn } = spawner(sim);
artPaintBudget(1e9);
const art = new ArtSprites();
const tiles = { waterLevel: () => -1e9, ground: () => 0 } as unknown as ReadonlyTiles;
const [CW, CH] = [84, 60];
const rows: [string, string, number][] = [['shellback', 'shellback', 0], ['shellback', 'shellback', 1], ['shellback', 'shellbackCurled', 0], ['webSpinner', 'webSpinner', 0], ['webSpinner', 'webSpinner', 1.6], ['web', 'web', 0], ['cocoon', 'cocoon', 0], ['delver', 'delver', 0], ['delver', 'delver', 1.3], ['lampThief', 'lampThief', 0], ['packShellback', 'packShellback', 0], ['trailMark', 'trailMark', 0], ['trailMarkDown', 'trailMarkDown', 0], ['coldLamp', 'coldLamp', 0]];
const N = 8;
const [W, H] = [CW * N, CH * rows.length];
const px = new Uint32Array(W * H).fill(0xff4a4e52);
rows.forEach(([thing, id, vel], k) => {
  const e = spawn(thing, me.pos.x + 4, me.pos.y, {});
  if (e.actor) e.actor.onGround = true;
  e.vel.x = vel;
  for (let i = 0; i < N; i++) {
    const { sprite: s } = art.pick(e, id, CONTENT.art[id] as ArtDef, { dir: vel ? (i < 4 ? 0 : 2) : i }, vel ? (i % 4) * 0.14 : 0, { tiles, wind: { x: 0, y: 0 }, tick: i * 3 });
    const [x0, y0] = [i * CW + Math.floor((CW - s.w) / 2), (k + 1) * CH - s.h - 2];
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      const c = s.px[y * s.w + x] ?? 0;
      const [X, Y] = [x0 + x, y0 + y];
      if (c && X >= 0 && Y >= 0 && X < W && Y < H) px[Y * W + X] = c;
    }
  }
});
const dir = process.env.SHOT ?? '/tmp/shots';
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(`${dir}/deep.png`, png(W, H, px, 2));
