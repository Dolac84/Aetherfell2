// Draws folk at their brief deeds (content/posturesDeeds.ts), the old, the young and people holding each other into PNG sheets (SHOT=/some/dir), one row a deed over its cycle
import { CONTENT } from '../src/content';
import { ArtSprites } from '../src/render/entities/artSprites';
import { artPaintBudget } from '../src/render/entities/assembler';
import type { ArtDef, Entity, ReadonlyTiles } from '../src/types';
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
const [CW, CH, N] = [64, 56, 6];
const HELD: Record<string, string> = { dig: 'shovel', toss: 'waterBucket', dip: 'bucket', hammer: 'plank', sow: 'grain' };
interface Row { name: string; e: Entity; at: (i: number) => number; dir: number }
const rows: Row[] = [];
const body = (role: string): Entity => {
  const e = spawn(role === 'child' ? 'child' : 'villager', me.pos.x + 4, me.pos.y, {});
  if (e.npc) e.npc.role = role;
  else e.npc = { name: 'A B', role, home: { x: 0, y: 0 }, haunts: {}, locationId: 0, questId: null, stock: [] } as unknown as NonNullable<Entity['npc']>;
  if (e.actor) e.actor.onGround = true;
  return e;
};
for (const [id, p] of Object.entries(CONTENT.postures)) {
  if (!p.beat || id === 'asleep') continue;
  const e = body(id === 'play' || id === 'wail' ? 'child' : 'farmer');
  if (e.actor) {
    e.actor.act = { stance: id, since: 0, until: 1e9 };
    e.actor.weapon = HELD[id] ?? null;
  }
  for (const dir of [0, 1]) rows.push({ name: id, e, at: (i) => Math.floor((i / N) * p.pace * 20), dir });
}
for (const role of ['elder', 'child', 'farmer']) {
  const [still, walks] = [body(role), body(role)];
  walks.vel.x = 1.2;
  rows.push({ name: `${role} still`, e: still, at: (i) => i * 6, dir: 0 }, { name: `${role} walking`, e: walks, at: (i) => i * 3, dir: 0 });
}
const cols = 2;
const lines = Math.ceil(rows.length / cols);
const [W, H] = [CW * N * cols + 8, CH * lines];
const px = new Uint32Array(W * H).fill(0xff6a7a58);
rows.forEach((r, k) => {
  const [ox, oy] = [(k % cols) * (CW * N + 8), Math.floor(k / cols) * CH];
  for (let i = 0; i < N; i++) {
    const t = r.at(i);
    const id = CONTENT.things[r.e.def]?.sprite as string;
    const { sprite: s } = art.pick(r.e, id, CONTENT.art[id] as ArtDef, { dir: r.dir }, t / 20, { tiles, wind: { x: 0, y: 0 }, tick: t });
    const x0 = ox + i * CW + Math.floor((CW - s.w) / 2);
    const y0 = oy + CH - s.h - 2;
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      const c = s.px[y * s.w + x] ?? 0;
      const [X, Y] = [x0 + x, y0 + y];
      if (c && X >= 0 && Y >= 0 && X < W && Y < H) px[Y * W + X] = c;
    }
  }
});
const dir = process.env.SHOT ?? '/tmp/shots';
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(`${dir}/deeds.png`, png(W, H, px, 2));
console.log(rows.map((r) => r.name).join(', '));
