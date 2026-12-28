// Judges a filmed first-person move by the craft of animation (wind-up, easing, arcs, spacing, follow-through, steady wrists) and of picture-making (clear crosshair, leading lines, low and to one side, room left open)
import { dirAngle } from '../../src/content';
import type { SwingDir } from '../../src/types';
import type { P2, Phase, ViewMove, ViewShot } from './viewFilm';

/** What a good move keeps to. Places and lengths in screen heights, turns in rad, times in frames (60 a second). */
export const VIEW_MARKS = {
  /** At rest: share of the view painted; how far below the middle and to a side it sits; the steepest and flattest lean of its line (rad off level). */
  rest: { area: [0.005, 0.06], low: 0.22, side: 0.45, lean: [0.2, 1.4] },
  /** The most of the crosshair's circle covered while you wait or aim, and the most of the view painted at any time. */
  mark: 0.05,
  most: 0.16,
  /** How near the crosshair a set arrow's line runs on to. */
  lead: 0.12,
  /** Wound up full, the tip starts at least this far back from where it hits, near the view's edge (`tap`: a quick one); it runs on at least this far after. */
  back: 0.4,
  tap: 0.06,
  on: 0.1,
  /** The blow's fastest frame against its mean (weight gathers), and frames of it in view. */
  snap: 1.4,
  seen: 2,
  /** The most the blow's path bows off the straight line across the view, a share of its length. */
  bow: 0.1,
  /** What meets something keeps no more than this share of the speed it struck with, and is left in view. */
  met: 0.4,
  /** One frame's step against the steps either side (a pop), from this long; places it doubles back while easing. */
  pop: { from: 0.09, times: 3.2 },
  jitter: 6,
  /** Hands are pictures: how often one goes back to a picture it left within `back` frames, and the share of slow frames that may bring a new one. */
  pics: { back: 6, flips: 1, fresh: 0.25 },
  /** At a craft: the most of the view that comes or goes in one frame, and the least painted on each side of it at once. */
  blink: 0.016,
  hands: 0.006,
  /** Rad a wrist is bent, and rad hand or forearm turns in one frame beyond the blade's own turn (a snapped wrist). */
  bent: 0.95,
  snapped: 0.35,
  /** Rad the cut may run off the way it was asked for. */
  way: 0.35,
  /** From one frame to the next a swing slows to no less than this share of its speed once it is this fast a share of its fastest (weight carries on). */
  stop: { from: 0.4, to: 0.2 },
  /** Frames on the way home the hand may run back along the cut, this near its path. */
  bounce: { near: 0.03, frames: 3 },
  /** The way into a move starts gently: its first frame against its fastest. */
  start: 0.75,
} as const;

const d = (a: P2, b: P2): number => Math.hypot(a.x - b.x, a.y - b.y);
const inView = (p: P2): boolean => Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.56;
const of = (s: readonly ViewShot[], ...ph: Phase[]): ViewShot[] => s.filter((q) => ph.includes(q.phase));

/** Distance from the crosshair to the line through `l`, carried on past its far end (Infinity when it runs away from it). */
export function leadOff(l: [P2, P2]): number {
  const [a, b] = l;
  const L = Math.max(1e-6, d(a, b));
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  return -(a.x * u.x + a.y * u.y) < 0 ? Infinity : Math.abs(a.x * u.y - a.y * u.x);
}

export function judgeView(m: ViewMove): { bad: string[]; numbers: string } {
  const M = VIEW_MARKS;
  const bad: string[] = [];
  const n: string[] = [];
  const num = (k: string, v: number, p = 2): void => { n.push(`${k} ${Number.isFinite(v) ? v.toFixed(p) : 'away'}`); };
  const s = m.shots;
  const bow = m.weapon.includes('bow');
  const rest = of(s, 'rest').at(-1);
  if (!rest || !rest.area) return { bad: ['draws nothing'], numbers: '' };

  // --- The picture it makes.
  const lean = Math.abs(Math.atan((rest.tip.y - rest.hand.y) / Math.max(1e-6, Math.abs(rest.tip.x - rest.hand.x))));
  num('rest area', rest.area, 3);
  num('low', rest.mid.y);
  num('side', Math.abs(rest.mid.x));
  num('lean', lean);
  if (rest.area < M.rest.area[0]) bad.push('too small at rest');
  if (rest.area > M.rest.area[1]) bad.push('fills the view at rest');
  if (rest.mid.y < M.rest.low) bad.push('rests too high');
  if (Math.abs(rest.mid.x) < M.rest.side) bad.push('rests in the middle');
  if (lean < M.rest.lean[0] || lean > M.rest.lean[1]) bad.push('rests square to the frame');
  // A bow coming up may sweep past it; from then on you aim by it.
  const wait = bow ? [...of(s, 'rest', 'hold'), ...of(s, 'wind').slice(34)] : of(s, 'rest');
  const mark = Math.max(...wait.map((q) => q.mark));
  num('mark', mark);
  if (m.move !== 'craft' && mark > M.mark) bad.push('covers the crosshair');
  const most = Math.max(...s.map((q) => q.area));
  num('most', most);
  if (most > M.most) bad.push('walls off the view');
  let flips = 0;
  let fresh = 0;
  let slow = 0;
  for (const who of new Set(s.flatMap((q) => Object.keys(q.pics)))) {
    const seen = s.map((q) => q.pics[who]);
    seen.forEach((p, i) => {
      if (!i || p === undefined || seen[i - 1] === undefined) return;
      if (s[i]?.phase !== 'strike' && s[i]?.phase !== 'through') slow++;
      if (p === seen[i - 1]) return;
      if (s[i]?.phase !== 'strike' && s[i]?.phase !== 'through') fresh++;
      if (seen.slice(Math.max(0, i - M.pics.back), i - 1).includes(p)) flips++;
    });
  }
  num('flips', flips, 0);
  num('new pictures', fresh / Math.max(1, slow));
  if (flips > M.pics.flips) bad.push('a hand flickers between two pictures');
  if (fresh / Math.max(1, slow) > M.pics.fresh) bad.push('a hand turns like a model');
  if (m.move === 'craft') {
    // Hands and what they hold rise and sink: nothing blinks in or out, and both hands are at it.
    const blink = Math.max(...s.map((q, i) => (i ? Math.abs(q.area - (s[i - 1] as ViewShot).area) : 0)));
    num('blink', blink, 3);
    if (blink > M.blink) bad.push('something blinks in or out');
    const sides = Math.max(...s.map((q) => Math.min(q.left, q.right)));
    num('both hands', sides, 3);
    if (sides < M.hands) bad.push('works with one hand');
    return { bad, numbers: n.join(', ') };
  }
  if (m.move === 'rest') return { bad, numbers: n.join(', ') };

  // --- How it moves.
  const steps = s.map((q, i) => (i ? { tip: d(q.tip, (s[i - 1] as ViewShot).tip), hand: d(q.hand, (s[i - 1] as ViewShot).hand) } : { tip: 0, hand: 0 }));
  let pop = 0;
  let where = '';
  for (let i = 2; i < s.length - 1; i++) {
    const three = [s[i - 1], s[i]] as ViewShot[];
    // A bow springs back when let go: that jump is the shot.
    if (bow && (s[i] as ViewShot).phase === 'through' && (s[i - 2] as ViewShot).phase !== 'through') continue;
    // So does the ring of a blow that landed.
    if (m.hit && (s[i] as ViewShot).phase === 'through') continue;
    for (const k of ['tip', 'hand'] as const) {
      if (!three.every((q) => inView(q[k]))) continue;
      const st = (steps[i] as (typeof steps)[number])[k];
      const by = Math.max((steps[i - 1] as (typeof steps)[number])[k], (steps[i + 1] as (typeof steps)[number])[k], 0.012);
      if (st > M.pop.from && st / by > pop) {
        pop = st / by;
        where = (s[i] as ViewShot).phase;
      }
    }
  }
  num('pop', pop, 1);
  if (pop > M.pop.times) bad.push(`jumps (${where})`);
  const easing = of(s, 'wind', 'home');
  let back = 0;
  for (let i = 2; i < easing.length; i++) {
    const [a, b, c] = [easing[i - 2], easing[i - 1], easing[i]] as [ViewShot, ViewShot, ViewShot];
    const [u, v] = [{ x: b.hand.x - a.hand.x, y: b.hand.y - a.hand.y }, { x: c.hand.x - b.hand.x, y: c.hand.y - b.hand.y }];
    if (Math.hypot(u.x, u.y) > 0.003 && Math.hypot(v.x, v.y) > 0.003 && u.x * v.x + u.y * v.y < 0) back++;
  }
  num('jitter', back, 0);
  if (back > M.jitter) bad.push('shakes about');
  const wi = s.findIndex((q) => q.phase === 'wind');
  if (wi > 0) {
    const run = steps.slice(wi, wi + 24).map((q) => q.hand);
    const start = Math.max(run[0] ?? 0, run[1] ?? 0) / Math.max(0.01, ...run);
    num('start', start);
    if (start > M.start) bad.push('starts with a jerk');
  }
  const worst = (v: (q: ViewShot, i: number) => number): [number, string] => s.reduce((w: [number, string], q, i) => (v(q, i) > w[0] ? [v(q, i), q.phase] : w), [0, '']);
  const [bent, bentAt] = worst((q) => (inView(q.hand) ? q.bent : 0));
  num('bent', bent);
  if (bent > M.bent) bad.push(`breaks the wrist (${bentAt})`);
  // Only while the hand is where it can be seen to.
  const [snapped, snapAt] = worst((q, i) => (i && inView(q.hand) && inView((s[i - 1] as ViewShot).hand) ? Math.max(q.handTurn, q.foreTurn) - q.bladeTurn : 0));
  num('snapped', snapped);
  if (snapped > M.snapped) bad.push(`snaps the wrist round (${snapAt})`);

  if (bow) {
    const full = of(s, 'hold').at(-1);
    if (!full) return { bad: [...bad, 'is never drawn full'], numbers: n.join(', ') };
    const lead = leadOff(full.line);
    num('lead', lead);
    if (lead > M.lead) bad.push('the arrow points off the mark');
    const drawn = d(full.line[0], full.hand);
    num('drawn', drawn);
    if (drawn < 0.2) bad.push('the draw hardly shows');
    // Weight: the string goes back slower and slower as it stacks up.
    const w = of(s, 'wind', 'hold').map((q) => d(q.line[0], q.hand));
    const peak = w.reduce((b, v, i) => (i && v - (w[i - 1] as number) > b[1] ? [i, v - (w[i - 1] as number)] : b), [0, 0]);
    const done = w.findIndex((v) => v > drawn * 0.97);
    num('gathers', (peak[0] as number) / Math.max(1, done));
    const after = of(s, 'through', 'home');
    const kick = Math.max(0, ...after.map((q) => d(q.hand, full.hand)));
    num('kick', kick);
    if (kick < 0.04) bad.push('no follow-through');
    return { bad, numbers: n.join(', ') };
  }
  const strike = of(s, 'strike');
  const blow = of(s, 'strike', 'through');
  const seen = blow.filter((q) => inView(q.tip) || inView(q.hand));
  // The way it strikes: where the tip goes in the frames about the hit.
  const at = s.indexOf(strike.at(-1) ?? (blow[0] as ViewShot));
  const [s0, s1] = [s[Math.max(0, at - 2)] as ViewShot, s[Math.min(s.length - 1, at + 3)] as ViewShot];
  const way = { x: s1.tip.x - s0.tip.x, y: s1.tip.y - s0.tip.y };
  const wl = Math.max(1e-6, Math.hypot(way.x, way.y));
  const along = (p: P2): number => ((p.x - rest.tip.x) * way.x + (p.y - rest.tip.y) * way.y) / wl;
  const thrust = m.way === 'thrust';
  const wound = of(s, 'wind', 'hold', 'strike');
  const anticip = thrust ? Math.max(0, ...wound.map((q) => q.hand.y - (blow.at(-1) as ViewShot).hand.y), ...wound.map((q) => d(q.hand, rest.hand))) : along((of(s, 'through')[0] ?? (blow[0] as ViewShot)).tip) - Math.min(...wound.map((q) => along(q.tip)));
  num('wind-up', anticip);
  // One that lands the moment it is asked for has no time for any.
  if (!(m.tap && strike.length <= 3) && anticip < (thrust || m.tap ? M.tap : M.back)) bad.push('no wind-up');
  const hit = strike.at(-1) ?? blow[0];
  const on = hit ? Math.max(0, ...of(s, 'through').map((q) => along(q.tip) - along(hit.tip))) : 0;
  num('follow-through', on);
  if (!thrust && !m.hit && on < M.on) bad.push('no follow-through');
  const bs = blow.map((q) => (steps[s.indexOf(q)] as { tip: number }).tip);
  const snap = Math.max(...bs) / Math.max(1e-6, bs.reduce((a, b) => a + b, 0) / bs.length);
  num('snap', snap, 1);
  if (snap < M.snap) bad.push('moves at one speed');
  num('frames in view', seen.length, 0);
  if (seen.length < M.seen) bad.push('the blow is never seen');
  if (!thrust) {
    const a = dirAngle(m.way as SwingDir);
    const off = Math.acos(Math.max(-1, Math.min(1, (way.x * Math.cos(a) + way.y * Math.sin(a)) / wl)));
    num('off its way', off);
    if (off > M.way) bad.push('cuts the wrong way');
  }
  const top = Math.max(...bs);
  // Counted from the hit: between wind-up and blow it rightly turns about.
  const from = strike.length;
  const dead = bs.some((v, i) => i > from && (bs[i - 1] as number) > top * M.stop.from && v < (bs[i - 1] as number) * M.stop.to * (thrust ? 0.5 : 1));
  if (dead && !m.hit) bad.push('stops dead');
  // Its first quarter second: after that it is rising to rest, wherever that lies.
  const home = of(s, 'home').slice(0, 15);
  let back2 = 0;
  home.slice(1).forEach((q, i) => {
    const o = home[i] as ViewShot;
    const u = { x: q.hand.x - o.hand.x, y: q.hand.y - o.hand.y };
    if (thrust || !inView(q.hand) || Math.hypot(u.x, u.y) < 0.003) return;
    if (blow.some((b, j) => j > 0 && d(b.hand, q.hand) < M.bounce.near && (b.hand.x - (blow[j - 1] as ViewShot).hand.x) * u.x + (b.hand.y - (blow[j - 1] as ViewShot).hand.y) * u.y < 0)) back2++;
  });
  num('back along', back2, 0);
  if (back2 > M.bounce.frames && m.hit !== 'hard') bad.push('bounces back along the cut');
  const thru = of(s, 'through');
  const end = thru.at(-1);
  if (m.hit) {
    // The hold is the sim's own; then what is left of its speed.
    const before = Math.max(...strike.map((q) => (steps[s.indexOf(q)] as { tip: number }).tip));
    const after = Math.max(0, ...thru.slice(-8).map((q) => (steps[s.indexOf(q)] as { tip: number }).tip));
    num('speed kept', after / Math.max(1e-6, before));
    if (after > before * M.met) bad.push('goes through it as through air');
    if (end && !inView(end.hand) && !inView(end.tip)) bad.push('leaves the view though it met something');
  } else if (!thrust && end && (inView(end.hand) || inView(end.tip))) bad.push('ends inside the view');
  const shown = (m.hit ? strike : blow).filter((q) => inView(q.tip)).map((q) => q.tip);
  if (!thrust && !m.tap && shown.length > 2) {
    const [a, b] = [shown[0] as P2, shown.at(-1) as P2];
    const L = Math.max(1e-6, d(a, b));
    const bow2 = Math.max(...shown.map((p) => Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / L)) / L;
    num('bowed', bow2, 3);
    if (bow2 > M.bow) bad.push('goes round a bend');
  }
  return { bad, numbers: n.join(', ') };
}
