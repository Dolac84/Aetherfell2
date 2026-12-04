// WATERCORE: the seeds every check walks, the pass/fail counting, and the bridge helpers the bridge, port and
// body checks all share (gather a world's spans, walk one as a body would, load just its chunks).
import { Simulation, createState } from '../src/sim';
import { CONTENT, validateContent } from '../src/content';
import { CHUNK_SIZE } from '../src/types';
import { landOf } from '../src/sim/world/terrain';
import { waysTouching } from '../src/sim/world/roads';
import { spanAt, spanBox } from '../src/sim/world/decks';
import type { Span } from '../src/sim/world/decks';
import { check } from './smokeKit';

export { check };

/** The worlds every water check walks. */
export const SEEDS = [1, 7, 4242, 90210];

const problems = validateContent(CONTENT);
check('content validates (water, bridges, harbours)', problems.length === 0, problems.join('; '));

/** Every bridge span in a world, once each. */
export function gather(seed: number): Span[] {
  const land = landOf(seed);
  const out = new Map<string, Span>();
  for (let ry = -7; ry < 7; ry++) for (let rx = -7; rx < 7; rx++) for (const w of waysTouching(land, rx, ry)) for (const s of w.spans) out.set(s.key, s);
  return [...out.values()];
}

/** Walk the middle of a span end to end a tenth of a metre at a time as a body would (stepping up at most 0.55 m onto a floor); returns the worst step and whether the deck was walked at its top. */
export function walk(sim: Simulation, s: Span): { worst: number; onDeck: boolean } {
  const lc = Math.floor((s.l0 + s.l1) / 2) + 0.5;
  let z = -Infinity;
  let worst = 0;
  let onDeck = true;
  const trace: string[] = [];
  const from = s.ramps[0] ? s.c0 - 2 : s.c0;
  const to = s.ramps[1] ? s.c1 + 2.5 : s.c1;
  const back = !s.ramps[0] && s.ramps[1];
  for (let i = 0; i <= (to - from) * 10; i++) {
    const c = back ? to - i * 0.1 : from + i * 0.1;
    const { x, y } = spanAt(s, c, lc);
    const g = sim.tiles.ground(x, y);
    const lvl = sim.tiles.waterLevel(x, y);
    const base = g >= lvl ? g : lvl - 1.1;
    const up = sim.state.volume.floorBelow(x, y, (Number.isFinite(z) ? z : base) + 0.55);
    const floor = Math.max(base, up);
    if (Number.isFinite(z)) worst = Math.max(worst, floor - z);
    z = floor;
    trace.push(floor.toFixed(1));
    if (c >= s.c0 && c <= s.c1 && Math.abs(floor - s.top) > 0.01 && g < s.top - 1) onDeck = false;
  }

  if (worst > 0.56) console.log('  BAD', s.key, s.axis, s.c0, s.c1, 'l', s.l0, s.l1, s.top, s.ramps.join(), worst.toFixed(2), onDeck, trace.join(' '));
  return { worst, onDeck };
}

/** A world with only the chunks these spans touch loaded. */
export function load(seed: number, spans: Span[]): Simulation {
  const sim = new Simulation(createState(seed));
  for (const s of spans) {
    const b = spanBox(s);
    for (let cy = Math.floor((b.y0 - 2) / CHUNK_SIZE); cy <= Math.floor((b.y1 + 2) / CHUNK_SIZE); cy++) {
      for (let cx = Math.floor((b.x0 - 2) / CHUNK_SIZE); cx <= Math.floor((b.x1 + 2) / CHUNK_SIZE); cx++) sim.tiles.chunk(cx, cy);
    }
  }
  return sim;
}
