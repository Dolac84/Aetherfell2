// STILL TREES: a tree near you is one solid set of pixels that never changes as you walk round it, with one shadow; far off it is a card that melts from side to side
import { CONTENT } from '../src/content';
import { tileCode, TILES } from '../src/content/tiles';
import type { ArtDef } from '../src/types';
import { TileBillboards, type TileBillboard } from '../src/render/raycaster/tileBillboards';
import { cardShare, nearShare, nextSide, pointShare, STILL } from '../src/render/raycaster/stillness';
import { assemble } from '../src/render/entities/assembler';
import { POINT_BYTES } from '../src/render/entities/bodyPoints';
import { lyingItem } from '../src/render/entities/itemLying';
import { solidBox } from '../src/render/entities/posing';
import { makePoints } from '../src/render/entities/paintJob';
import { check, failures, world } from './smokeKit';

const { sim, me } = world();
const T = sim.tiles;
const X = Math.floor(me.pos.x) + 2;
const Y = Math.floor(me.pos.y);
for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) T.setKind(X + i, Y + j, tileCode('grass') as 0);
T.setKind(X, Y, tileCode('oak') as 0);
const flora = new TileBillboards();
flora.light.x = 0.8;
flora.light.y = 0.6;
/** The oak, as drawn for an eye `d` m off, `a` radians round it. */
const seen = (a: number, d: number): TileBillboard | null => {
  let got: TileBillboard | null = null;
  const ex = X + 0.5 - Math.cos(a) * d;
  const ey = Y + 0.5 - Math.sin(a) * d;
  flora.each(T, ex, ey, T.ground(X, Y) + 1.6, Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), null, (b) => {
    if (TILES[b.kind]?.name === 'oak' && Math.hypot(b.x - X - 0.5, b.y - Y - 0.5) < 1) got = b;
  });
  return got;
};
const oak = seen(0, 7);
const still = oak?.still;
check('an oak is among the things that keep still', !!still?.points && still.near === 1);
const sides = (CONTENT.art[TILES[tileCode('oak')]?.sprite ?? ''] as ArtDef | undefined)?.views ?? 8;
if (still?.points) {
  // Once round first, so every side is painted (no stand-ins).
  for (let a = 0; a < Math.PI * 4; a += 0.05) seen(a, 7);
  const sets = new Set<unknown>();
  const ways = new Set<string>();
  const casts = new Set<unknown>();
  for (let a = 0; a < Math.PI * 2; a += 0.01) {
    const s = seen(a, 7)?.still;
    sets.add(s?.points);
    ways.add(`${s?.turn.x} ${s?.turn.y}`);
    casts.add(s?.cast);
  }
  check('walking all the way round it, it is the same pixels the whole way', sets.size === 1, `${sets.size} sets`);
  check('  ... standing the same way', ways.size === 1, `${ways.size} ways`);
  check('  ... and its shadow stays the one the sun sees', casts.size === 1 && !casts.has(null) && !casts.has(undefined), `${casts.size} pictures`);
  const { n, data } = still.points;
  let leaves = 0;
  let low = 255;
  for (let i = 0; i < n; i++) {
    if (!((data[i * POINT_BYTES + 11] ?? 0) & 1)) continue;
    leaves++;
    low = Math.min(low, data[i * POINT_BYTES + 1] ?? 255);
  }
  check('it is wood and leaves, few enough to draw a wood of', leaves > n / 2 && leaves < n && n < 12000, `${n} pixels, ${leaves} of them leaves`);
  check('  ... and no leaf lies about under the crown', low * still.points.cell + still.points.at[1] > 0.5, `lowest ${(low * still.points.cell + still.points.at[1]).toFixed(2)} m`);
  check(`by ${STILL.far} m it is the plain card`, seen(0.3, STILL.far + 3)?.still?.near === 0);
}

// Everything else that keeps still can be drawn so: grown of solids alone, something of it left once its leaves are thinned, and few enough pixels.
const wrong: string[] = [];
let most = 0;
let kinds = 0;
for (const [id, form] of Object.entries(CONTENT.art) as [string, ArtDef][]) {
  // Of a gauge's many frames (`fuelTank3`) one speaks for all.
  if (!form.still || (/[1-9]$/.test(id) && CONTENT.art[id.slice(0, -1)])) continue;
  kinds++;
  for (let v = 0; v < Math.min(4, form.variants ?? 1); v++) {
    const asm = assemble(id, form, v);
    const p = makePoints({ asm });
    most = Math.max(most, p.n);
    if (asm.solids.some((s) => s.card) || p.n < 12 || p.n > 14000) wrong.push(`${id} ${v}: ${p.n} pixels`);
  }
}
check('so does every other tree, plant, rock and placed thing, whole and cheap enough', kinds > 100 && !wrong.length, wrong.join(', ') || `${kinds} kinds, ${most} pixels at most`);

// Every item lies on the ground as itself, of pixels of its own.
const unlaid: string[] = [];
for (const id of [...Object.keys(CONTENT.items), 'gear:sword:iron:common', 'gear:cuirass:steel:fine', 'gear:bow:yew:common']) {
  const asm = lyingItem(id);
  const p = asm?.solids.length ? makePoints({ asm }) : null;
  const low = asm ? solidBox(asm.solids).min[1] : 1;
  if (!p || p.n < 6 || p.n > 6000 || Math.abs(low) > 0.01) unlaid.push(`${id}: ${p?.n ?? 0} pixels, ${low.toFixed(2)} m up`);
}
check('every item lies on the ground as a solid thing', !unlaid.length, unlaid.join(', ') || `${Object.keys(CONTENT.items).length} kinds`);

// Between near and far the card is whole before the first pixel goes, and nothing jumps.
let bare = 0;
let jump = 0;
let last = [1, 0];
for (let d = STILL.near - 2; d < STILL.far + 2; d += 0.02) {
  const now = [pointShare(nearShare(d)), cardShare(nearShare(d))];
  bare = Math.max(bare, 1 - Math.max(...now));
  jump = Math.max(jump, ...now.map((v, i) => Math.abs(v - (last[i] ?? 0))));
  last = now;
}
check('going off, it is always whole as one or the other, with no jump', bare === 0 && jump < 0.02, `bare ${bare.toFixed(3)}, most ${jump.toFixed(3)} at a step`);
// Its card, passing from one side to the next: the two trade places at the half way line.
jump = 0;
let was: number[] | null = null;
for (let turn = 2; turn <= 4; turn += 0.002) {
  const n = nextSide(turn, sides);
  const half = n.share / 2;
  const s = new Array<number>(sides).fill(0);
  s[Math.round(turn) % sides] = 1 - half;
  s[n.side] = half;
  if (was) for (let i = 0; i < sides; i++) jump = Math.max(jump, Math.abs((s[i] ?? 0) - (was[i] ?? 0)));
  was = s;
}
check('far off one side of it melts into the next with no jump', jump < 0.02, `most ${jump.toFixed(3)} at a step`);
if (failures()) throw new Error(`${failures()} still-tree check(s) failed`);
console.log('all still-tree checks passed');
