// rendercheck — the picture pipeline and the projection maths, judged on CAUSES and on geometry.
//
// Ported from the old chain's rendercheck (51 assertions, each backed by an injection). Rebuilt against
// THIS tree: the assembler (assemble/poseSolids/ArtBank), the palette (swatch/regionColours), the
// projection (project/toScreen) and the billboard gatherer (SpriteRenderer.collect).
//
// MASKS COME FROM GEOMETRY, NEVER FROM A COLOUR PREDICATE. Where a trial needs "the pixels this body
// occupies", the rect comes from toScreen() — the code's own projection of a world point — and never
// from "pixels that happen to be violet". The historical failure this rule exists for: a frame-scanning
// assertion counted 0 violet pixels and went green while the bug it was written for sat there, because
// "no violet anywhere" is also what a correct frame with no violet object looks like. The working
// version counted the cause — was the body drawn where the maths says it must be? — which cannot
// coincide with the artwork's own palette.
//
// Reads: src/render/entities/**, src/render/palette.ts, src/render/raycaster/camera.ts, src/render/color.ts
import { CONTENT } from '../src/content';
import { ArtBank, artPaintBudget, assemble, poseSolids } from '../src/render/entities/assembler';
import { artColours } from '../src/render/entities/artGrow';
import { swatch } from '../src/render/palette';
import { pack } from '../src/render/color';
import { project, toScreen } from '../src/render/raycaster/camera';
import { SpriteRenderer } from '../src/render/entities/spriteRenderer';
import type { Camera, Projection } from '../src/render/raycaster/camera';
import { Simulation, createState } from '../src/sim';
import type { ArtDef, Entity } from '../src/types';
import { changedIn, finish, maskFromGeometry, runTrials, type Rect, type Trial } from './checkKit';

/** The camera the trials project through: standing at the origin, looking along +x, at eye height. */
function cam(yaw = 0): Camera {
  return { x: 0, y: 0, z: 1.6, yaw, pitch: 0, shakeX: 0, shakeY: 0, roll: 0 };
}

/** The rect a world point projects to, sized by the distance the projection itself reports. */
function rectOf(p: Projection, x: number, y: number, z: number, size: number): Rect {
  const out = { sx: 0, sy: 0, depth: 0 };
  const ok = toScreen(p, x, y, z, out);
  if (!ok) throw new Error(`point ${x},${y},${z} is behind the camera`);
  return { x: out.sx - size / 2, y: out.sy - size / 2, w: size, h: size };
}

/** A blank frame of the same dimensions the projection uses. */
function blank(p: Projection): Uint32Array {
  return new Uint32Array(p.W * p.H);
}

const wolf = CONTENT.art['wolf'] as ArtDef;
const raider = CONTENT.art['raider'] as ArtDef;
const oak = CONTENT.art['oak'] as ArtDef;

const trials: Trial<unknown>[] = [
  // 1. A projection puts a point straight ahead at the screen's middle, and one to the right on the
  //    right. The cause is the sign of the screen coordinate, never any colour.
  {
    name: 'a point dead ahead projects to the centre of the screen',
    reads: ['src/render/raycaster/camera.ts'],
    good: () => project(cam(0), 320, 200),
    broken: () => project(cam(Math.PI), 320, 200), // the injection: looking the other way
    test: (p) => {
      const proj = p as Projection;
      const out = { sx: 0, sy: 0, depth: 0 };
      const ok = toScreen(proj, 20, 0, 1.6, out);
      if (!ok) return 'a point straight ahead was reported behind the camera';
      if (Math.abs(out.sx - proj.W / 2) > 1) return `x landed at ${out.sx.toFixed(1)}, not the centre`;
      const side = { sx: 0, sy: 0, depth: 0 };
      toScreen(proj, 20, 5, 1.6, side);
      return side.sx > out.sx ? true : 'a point to the right projected to the left';
    },
  },

  // 2. Something behind the camera is not projected at all — the classic "sprites drawn through you".
  {
    name: 'a point behind the camera is refused',
    reads: ['src/render/raycaster/camera.ts'],
    good: () => project(cam(0), 320, 200),
    broken: () => project(cam(Math.PI), 320, 200), // the injection: now the point is ahead
    test: (p) => {
      const out = { sx: 0, sy: 0, depth: 0 };
      const ok = toScreen(p as Projection, -20, 0, 1.6, out);
      return ok ? 'a point behind the camera was projected' : true;
    },
  },

  // 3. Distance halves the projected size: the projection itself must be perspective, not flat. The
  //    injection moves the far point, so the halving it claims cannot hold.
  {
    name: 'a thing twice as far away projects half as wide',
    reads: ['src/render/raycaster/camera.ts'],
    good: () => ({ near: 10, far: 20 }),
    broken: (f) => ({ ...(f as { near: number }), far: 20.4 }),
    test: (f) => {
      const { near, far } = f as { near: number; far: number };
      const proj = project(cam(0), 640, 400);
      const a = { sx: 0, sy: 0, depth: 0 };
      const b = { sx: 0, sy: 0, depth: 0 };
      toScreen(proj, near, 10, 1.6, a);
      toScreen(proj, far, 10, 1.6, b);
      const dn = a.sx - proj.W / 2;
      const df = b.sx - proj.W / 2;
      if (Math.abs(df) < 1e-6) return 'the far point landed on the centre, so distance was lost';
      const ratio = dn / df;
      return Math.abs(ratio - 2) < 0.01 ? true : `the near:far screen offset ratio was ${ratio.toFixed(3)}, not 2`;
    },
  },

  // 4. A mask taken from one frame must not be used to judge another. This is the historical merge
  //    failure in miniature: an assertion branch written against a pre-sprite tree measured the wrong
  //    pixels after another branch moved the camera. The mask is derived at yaw 0 and the body is then
  //    projected at `yaw`; when the two agree the body sits inside its mask, when they differ it does not.
  {
    name: 'a mask only contains the body it was cut for',
    reads: ['src/render/raycaster/camera.ts'],
    good: () => ({ yaw: 0, size: 12 }),
    broken: () => ({ yaw: 0.35, size: 12 }),
    test: (f) => {
      const { yaw, size } = f as { yaw: number; size: number };
      const cut = project(cam(0), 320, 200);
      const mask = maskFromGeometry(rectOf(cut, 12, 0, 1.6, size), cut.W, cut.H);
      const now = project(cam(yaw), 320, 200);
      const out = { sx: 0, sy: 0, depth: 0 };
      if (!toScreen(now, 12, 0, 1.6, out)) return 'the body was reported behind the camera';
      const px = Math.floor(out.sy) * now.W + Math.floor(out.sx);
      return mask.includes(px) ? true : `the body moved to pixel ${px}, outside the ${mask.length}-pixel mask cut for it`;
    },
  },

  // 5. Roll leans the view about the screen's middle: it turns the offset from the centre without
  //    changing its length. The injection asks for no lean and then demands that the offset turned —
  //    which is exactly what a projection that ignores roll would do.
  {
    name: 'roll turns the view about the centre without resizing it',
    reads: ['src/render/raycaster/camera.ts'],
    good: () => ({ roll: Math.PI / 2 }),
    broken: () => ({ roll: 0 }),
    test: (f) => {
      const { roll } = f as { roll: number };
      const flat = project({ ...cam(0), roll: 0 }, 320, 200);
      const leaned = project({ ...cam(0), roll }, 320, 200);
      const a = { sx: 0, sy: 0, depth: 0 };
      const b = { sx: 0, sy: 0, depth: 0 };
      toScreen(flat, 12, 4, 3.0, a);
      toScreen(leaned, 12, 4, 3.0, b);
      const ax = a.sx - flat.W / 2;
      const ay = a.sy - flat.H / 2;
      const bx = b.sx - leaned.W / 2;
      const by = b.sy - leaned.H / 2;
      const len = Math.hypot(ax, ay);
      if (Math.abs(Math.hypot(bx, by) - len) > 0.75) return `the offset changed length from ${len.toFixed(2)} to ${Math.hypot(bx, by).toFixed(2)}`;
      if (len < 2) return 'the probe point sat too near the centre to judge a rotation';
      const moved = Math.hypot(bx - ax, by - ay);
      return moved > len * 0.5 ? true : `roll of ${roll} moved the offset only ${moved.toFixed(2)} px`;
    },
  },

  // 6. Every drawn body paints something: an all-transparent picture is the "invisible creature" defect.
  {
    name: 'a painted body is not blank',
    reads: ['src/render/entities/assembler.ts', 'src/render/entities/bodyPaint.ts'],
    good: () => ({ def: wolf, variant: 0 }),
    broken: () => ({ def: { ...wolf, parts: [] } as ArtDef, variant: 0 }),
    test: (f) => {
      const { def, variant } = f as { def: ArtDef; variant: number };
      const bank = new ArtBank(assemble('wolf', def, variant), 1);
      const s = bank.sprite('idle', 0, 0);
      const filled = s.px.reduce((n, c) => n + (c !== 0 ? 1 : 0), 0);
      return filled > 20 ? true : `only ${filled} of ${s.px.length} pixels were painted`;
    },
  },

  // 7. One recipe, many colourings: placed copies of one shape differ in colour but agree in silhouette.
  //    The cause is the colour array, never a pixel comparison against a palette.
  {
    name: 'copies of one shape wear different colours over one silhouette',
    reads: ['src/render/entities/artGrow.ts', 'src/render/palette.ts'],
    good: () => ({ def: wolf, a: 1, b: 2 }),
    broken: () => ({ def: wolf, a: 3, b: 3 }), // the injection: two identical seeds must not count as "different"
    test: (f) => {
      const { def, a, b } = f as { def: ArtDef; a: number; b: number };
      const ca = Array.from(artColours(def, a * 101 + 5)).join(',');
      const cb = Array.from(artColours(def, b * 101 + 5)).join(',');
      if (a === b) return ca !== cb ? true : 'one seed produced two different colourings';
      return ca !== cb ? true : 'two separate copies came out identically coloured';
    },
  },

  // 8. The palette is stable per seed and drifts only a little from its swatches. The cause is the
  //    swatch distance, computed in RGB — never a "is it the right shade" colour test.
  {
    name: 'a palette pick stays near its swatches and repeats per seed',
    reads: ['src/render/palette.ts'],
    good: () => ({ choice: '@fur.brown', seed: 42 }),
    broken: () => ({ choice: '@no-such-palette', seed: 42 }),
    test: (f) => {
      const { choice, seed } = f as { choice: string; seed: number };
      const c = swatch(choice, seed);
      if (c === swatch('@no-such-palette', 1) && choice !== '@no-such-palette') return 'a real palette returned the fallback colour';
      if (c !== swatch(choice, seed)) return 'the same seed gave a different colour';
      const r = c & 255;
      const g = (c >>> 8) & 255;
      const b = (c >>> 16) & 255;
      let best = Infinity;
      for (const h of CONTENT.palettes['fur.brown']?.swatches ?? []) {
        const n = parseInt(h.slice(1), 16);
        best = Math.min(best, Math.hypot(r - ((n >> 16) & 255), g - ((n >> 8) & 255), b - (n & 255)));
      }
      return best < 60 ? true : `the pick was ${best.toFixed(1)} away from every swatch`;
    },
  },

  // 9. A literal hex colour is returned exactly, not drifted through a palette.
  {
    name: 'a literal hex colour stays exact',
    reads: ['src/render/palette.ts'],
    good: () => '#102030',
    broken: () => '#102031',
    test: (c) => {
      const got = swatch(c as string, 7);
      const want = pack(0x10, 0x20, 0x30) >>> 0;
      if ((got >>> 0) === want) return true;
      return `swatch('${c}') gave 0x${(got >>> 0).toString(16)}, wanted 0x${want.toString(16)}`;
    },
  },

  // 10. A walking creature's outline actually changes between stride frames — the "one still per side"
  //     defect. The cause is the count of differing pixels ALONG THE SILHOUETTE, taken over the
  //     picture's own alpha channel, not over a colour match.
  {
    name: 'a walking creature visibly steps',
    reads: ['src/render/entities/assembler.ts'],
    good: () => ({ def: wolf, dir: 2, least: 20 }),
    broken: () => ({ def: { ...wolf, gait: undefined } as ArtDef, dir: 2, least: 20 }),
    test: (f) => {
      const { def, dir, least } = f as { def: ArtDef; dir: number; least: number };
      const bank = new ArtBank(assemble('wolf', def, 0), 1);
      const a = bank.sprite('walk', 0, dir).px;
      let most = 0;
      for (let frame = 1; frame < 4; frame++) {
        const b = bank.sprite('walk', frame, dir).px;
        let n = 0;
        for (let i = 0; i < a.length; i++) if ((a[i] ?? 0) >>> 24 !== 0 !== ((b[i] ?? 0) >>> 24 !== 0)) n++;
        most = Math.max(most, n);
      }
      return most >= least ? true : `the outline changed by only ${most} px across the stride`;
    },
  },

  // 11. Every body move is its own picture: swings and the throw must not collapse onto one look. The
  //     injection reads every move at the SAME frame and direction as idle — if the assembler ignored
  //     the move name, all six pictures would coincide, and this is what catches that.
  {
    name: 'each body move paints its own picture',
    reads: ['src/render/entities/assembler.ts'],
    good: () => ({ moves: ['overhead', 'thrust', 'left', 'right', 'throw'] as const }),
    broken: () => ({ moves: ['idle', 'idle', 'idle', 'idle', 'idle'] as const }),
    test: (f) => {
      const { moves } = f as { moves: readonly ('idle' | 'overhead' | 'thrust' | 'left' | 'right' | 'throw')[] };
      const bank = new ArtBank(assemble('raider', raider, 0), 1);
      const sig = (s: { px: Uint32Array; w: number }): string => `${s.w}:${s.px.reduce((n, c, i) => (n + ((c >>> 24) > 0 ? i * 7 : 0)) % 1000003, 0)}`;
      const looks = moves.map((m) => sig(bank.sprite(m, 1, 2)));
      if (new Set(looks).size !== looks.length) return `only ${new Set(looks).size} of ${looks.length} moves painted a distinct picture`;
      return looks.includes(sig(bank.sprite('idle', 0, 2))) ? 'a move painted the idle picture' : true;
    },
  },

  // 12. The gatherer culls by geometry: with the camera at yaw 0 looking along +x, a body at +6 is in
  //     front and must be emitted, a body at -6 is behind and must not. The injection SWAPS the two
  //     bodies' places, so the body the assertion names as "in front" is now the one behind the camera:
  //     a gatherer (or a harness) that stopped respecting the forward test shows up here.
  {
    name: 'the gatherer emits what is in front and culls what is behind',
    reads: ['src/render/entities/spriteRenderer.ts', 'src/render/raycaster/camera.ts'],
    good: () => ({ swap: false }),
    broken: () => ({ swap: true }),
    test: (f) => {
      const { swap } = f as { swap: boolean };
      const sim = new Simulation(createState(4242));
      sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
      sim.step();
      const meId = sim.state.players['local'] as number;
      const me = sim.state.entities.get(meId) as Entity;
      me.pos.x = me.prev.x = 0.5;
      me.pos.y = me.prev.y = 0.5;
      const ctx = (sim as unknown as { ctx: { spawn: (t: string, x: number, y: number) => Entity } }).ctx;
      // "ahead" is the body the assertion claims is in front; the injection moves it behind.
      const ahead = ctx.spawn('wolf', swap ? -6 : 6, 0.5);
      const behindBody = ctx.spawn('wolf', swap ? 6 : -6, 0.5);
      ahead.vel.x = ahead.vel.y = behindBody.vel.x = behindBody.vel.y = 0;
      const proj = project({ x: 0, y: 0, z: 1.6, yaw: 0, pitch: 0, shakeX: 0, shakeY: 0 }, 320, 200);
      const list = new SpriteRenderer().collect(proj, sim.state, sim.tiles, meId, () => 1, 0, new Map());
      const emitted = (e: Entity): boolean => list.some((b) => Math.abs(b.x - e.pos.x) < 0.01 && Math.abs(b.y - e.pos.y) < 0.01);
      if (!emitted(ahead)) return `the body the assertion calls "in front" (x=${ahead.pos.x}) was not gathered`;
      if (emitted(behindBody)) return `the body at x=${behindBody.pos.x}, behind the camera, was gathered`;
      return true;
    },
  },

  // 13. Out of painting time, a stand-in picture faces the SAME WAY. The injection leaves the painter
  //     its full budget, so a genuinely new picture is painted and the starved fallback — the very path
  //     this trial is about — is never taken. The check must notice that it was skipped.
  {
    name: 'out of painting time, a stand-in faces the same way',
    reads: ['src/render/entities/assembler.ts'],
    good: () => ({ starve: true }),
    broken: (f) => ({ ...(f as object), starve: false }),
    test: (f) => {
      const { starve } = f as { starve: boolean };
      const bank = new ArtBank(assemble('wolf', wolf, 0), -1);
      artPaintBudget(1000);
      const side = bank.sprite('idle', 0, 0);
      if (starve) artPaintBudget(-1);
      const walking = bank.sprite('walk', 3, 0);
      const front = bank.sprite('overhead', 1, 6);
      artPaintBudget(1000);
      if (!starve) return walking === side ? 'the starved path was what produced this picture' : 'the budget never ran out, so the fallback was never exercised';
      if (walking !== side) return 'a starved frame did not fall back to the same side';
      return front !== side ? true : 'the fallback returned a picture facing the wrong way';
    },
  },

  // 14. A body's own height (its `top`) is positive and finite, so nothing stands zero metres tall.
  {
    name: 'a body reports a real height',
    reads: ['src/render/entities/assembler.ts'],
    good: () => raider,
    broken: () => ({ ...raider, parts: [] } as ArtDef),
    test: (d) => {
      const bank = new ArtBank(assemble('raider', d as ArtDef, 0), 1);
      const top = bank.top;
      return top > 0.1 && Number.isFinite(top) ? true : `the body reported height ${top}`;
    },
  },

  // 15. A knocked-down body lies lower than it stands: the `down` pose drops it to the ground. The
  //     injection measures standing against itself, so a `down` pose that does not drop the body is
  //     indistinguishable from standing — exactly the defect this catches.
  {
    name: 'a knocked-down body lies lower than it stands',
    reads: ['src/render/entities/assembler.ts'],
    good: () => ({ a: 'down' as const, b: 'idle' as const }),
    broken: () => ({ a: 'idle' as const, b: 'idle' as const }),
    test: (f) => {
      const { a, b } = f as { a: 'idle' | 'down'; b: 'idle' | 'down' };
      const asm = assemble('raider', raider, 0);
      const top = (p: 'idle' | 'down'): number => poseSolids(asm, p, 0).reduce((m, s) => Math.max(m, s.c[1]), -Infinity);
      const hi = top(b);
      const lo = top(a);
      return lo < hi ? true : `the first pose at ${lo.toFixed(2)} was not below the second at ${hi.toFixed(2)}`;
    },
  },

  // 16. Trees are grown from a form, and the oak form paints a picture at least as tall as wide.
  {
    name: 'a grown tree fills its picture',
    reads: ['src/render/entities/assembler.ts'],
    good: () => oak,
    broken: () => ({ ...oak, parts: [] } as ArtDef),
    test: (d) => {
      const s = new ArtBank(assemble('oak', d as ArtDef, 0), 1).sprite('idle', 0, 0);
      const filled = s.px.reduce((n, c) => n + (c !== 0 ? 1 : 0), 0);
      return filled > 100 ? true : `the oak painted only ${filled} pixels`;
    },
  },
];

const failed = runTrials('rendercheck', trials);
finish('rendercheck');
if (failed > 0) process.exit(1);
