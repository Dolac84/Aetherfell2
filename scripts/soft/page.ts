// The real world and renderer on a pretend page: takes the steps of `npm run look`, noting down what the card is told (glNote.ts)
import { emptyInput } from '../../src/types/input';
import type { Entity, InputSnapshot, SimEvent } from '../../src/types';
import { noter } from './glNote';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const process: { argv: string[]; env: Record<string, string | undefined>; exit(code: number): never };
const [out = '', ...steps] = process.argv.slice(2);
const [W = 640, H = 360] = (process.env['SIZE'] ?? '640x360').split('x').map(Number);
const FRAME = 0.05;
/** Seconds before a picture that are drawn frame by frame (for what flies, fades or flows); a longer wait only runs the world. */
const LIVE = 3;
/** Frames before a picture that are drawn whole. */
const WHOLE = 8;

// The clock moves a hair at each look and a step each frame: the same steps give the same picture, to the pixel.
let ms = 5e5;
performance.now = () => (ms += 0.05);
let s = Number(process.env['SEED'] ?? 4242);
const seed = s;
Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const note = noter(out);
const none = (): void => undefined;
const el = (): any => ({ style: {}, dataset: {}, width: W, height: H, offsetLeft: 0, offsetTop: 0, classList: { add: none, remove: none, toggle: none }, remove: none, append: none, appendChild: none, addEventListener: none, insertAdjacentElement: none, setAttribute: none, getContext: (k: string) => (k === 'webgl2' ? note.gl : null) });
const page = { addEventListener: none, removeEventListener: none, dispatchEvent: none, innerWidth: W, innerHeight: H, devicePixelRatio: 1 };
Object.assign(globalThis, { window: page, document: { createElement: el, addEventListener: none, getElementById: () => null, head: el(), body: el() }, ResizeObserver: class { observe = none; disconnect = none; }, localStorage: { getItem: () => null, setItem: none } });

/** The keys that are a move of the body and nothing else; the rest go through windows and hands only a browser has. */
const KEYS: Record<string, Partial<InputSnapshot>> = {
  KeyW: { forward: 1 }, KeyS: { forward: -1 }, KeyD: { strafe: 1 }, KeyA: { strafe: -1 }, ShiftLeft: { sprint: true }, KeyX: { crouch: true }, Space: { jump: true, jumpHeld: true },
  KeyE: { interact: true }, KeyF: { grab: true }, KeyG: { throwHeld: true }, KeyR: { sheathe: true }, KeyZ: { rest: true }, KeyQ: { cast: true }, click: { attack: true, click: true }, rclick: { block: true },
};
const PRESSED = ['jump', 'interact', 'grab', 'throwHeld', 'sheathe', 'rest', 'cast', 'click'] as const;

async function main(): Promise<void> {
  // After the page is in place: they look for it as they load.
  const [{ Renderer }, { GpuCard }, { JobPool }, { Simulation, createState }] = await Promise.all([import('../../src/render/renderer'), import('../../src/render/gpu/gpuCard'), import('../../src/jobs/jobPool'), import('../../src/sim')]);
  const sim = new Simulation(createState(seed));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  const me = (): Entity => sim.state.entities.get(sim.state.players['local'] as number) as Entity;
  const jobs = new JobPool(null);
  const canvas = el();
  const view: any = new Renderer(canvas, new GpuCard(canvas), sim.sampler, sim.tiles, jobs);
  view.viewport.setTargetHeight(H);
  const settings = JSON.parse(process.env['SETTINGS'] ?? '{}') as { [k: string]: unknown };
  for (const [k, v] of Object.entries(settings)) if (k in view.options.fx) view.options.fx[k] = v;
  note.mark('size', view.viewport.width, H);
  const look = { yaw: 0, pitch: 0 };
  Object.assign(globalThis, { noGrave: { sim: () => sim, view: () => view, input: { mouse: look } } });
  (page as any).noGrave = (globalThis as any).noGrave;
  const held = new Set<string>();
  let fresh = new Set<string>();

  const draw = (whole: boolean): void => {
    ms += FRAME * 1000;
    note.mark(whole ? 'whole' : 'part');
    view.render({ state: sim.state, tiles: sim.tiles, localId: me().id, alpha: 1, selfAlpha: 1, yaw: look.yaw, pitch: look.pitch, dt: FRAME });
  };
  const step = (seen: boolean): void => {
    const input: any = { ...emptyInput(sim.state.tick, look.yaw), pitch: look.pitch };
    for (const k of held) for (const [f, v] of Object.entries(KEYS[k] ?? {})) if (fresh.has(k) || !(PRESSED as readonly string[]).includes(f)) input[f] = v;
    fresh = new Set();
    sim.enqueue({ type: 'input', playerId: 'local', input });
    const events: SimEvent[] = sim.step();
    if (seen) for (const e of events) view.onEvent(e, sim.state, me().id);
  };
  let ready = '';
  /** Has the land and buildings round the traveller built, as the game does behind its cover. */
  const arrive = (): void => {
    const { x, y } = me().pos;
    const here = `${sim.state.realm} ${Math.round(x / 24)} ${Math.round(y / 24)}`;
    if (here === ready) return;
    ready = here;
    while (!view.seen) draw(false);
    for (let i = 0; i < 900; i++) {
      view.lod.beginFrame(50, x, y);
      jobs.pump(50);
      view.gpu.prepare(x, y);
      if (view.gpu.terrain.settled && i > 3) break;
    }
    for (let i = 0; i < 400 && view.gpu.sheets && !view.gpu.sheets.settled; i++) view.gpu.sheets.step();
    for (let i = 0; i < 60 && !(i > 4 && view.gpu.settled); i++) draw(false);
  };
  const run = (secs: number): void => {
    const n = Math.max(1, Math.round(secs / FRAME));
    for (let i = 0; i < n; i++) {
      const live = n - i <= LIVE / FRAME;
      if (live) arrive();
      step(live);
      if (live) draw(false);
    }
  };
  let shots = 0;
  const shoot = (label: string): void => {
    arrive();
    // The frames on the way left the view undrawn: the eyes get used to this light at once.
    if (view.gpu.eyes?.pass) view.gpu.eyes.pass.last = -Infinity;
    for (let i = 0; i < WHOLE; i++) draw(true);
    note.mark('shot', label);
    shots++;
  };
  run(1);
  for (const one of steps) {
    const [, hold, kind = '', arg = ''] = /^(down:|up:)?(\w+)(?::([^]*))?$/.exec(one) ?? [];
    const nums = arg.split(',').map(Number) as [number, number];
    if (kind === 'cheat') {
      const [id = '', ...v] = arg.split('=');
      const text = v.join('=');
      const value = text === '' || text === 'true' ? true : text === 'false' ? false : Number.isFinite(Number(text)) ? Number(text) : text;
      sim.enqueue({ type: 'cheat', playerId: 'local', cheat: id, value } as never);
      for (let i = 0; i < 4; i++) step(false);
    } else if (kind === 'turn') Object.assign(look, { yaw: nums[0], pitch: nums[1] ?? 0 });
    else if (kind === 'key' || kind === 'click' || kind === 'rclick') {
      const [code = '', secs] = kind === 'key' ? arg.split(',') : [kind, arg];
      if (!KEYS[code]) throw new Error(`"${one}": without a browser only ${Object.keys(KEYS).join(' ')} can be pressed`);
      if (hold !== 'up:') held.add(code), fresh.add(code);
      if (!hold) run(Number(secs || 0.1));
      if (hold !== 'down:') held.delete(code), step(true);
    } else if (kind === 'js') new Function(`${arg}`)();
    else if (kind === 'wait') run(nums[0]);
    else if (kind === 'sleep') {
      const near = [...sim.state.entities.values()].filter((e) => e !== me() && Math.hypot(e.pos.x - me().pos.x, e.pos.y - me().pos.y) < 9);
      const bed = near.find((e) => e.def === 'bed' || e.def === 'hammock');
      near.filter((e) => e.ai).forEach((e, i) => { (e.ai as any).asleep = { bed: bed && i < 2 ? bed.id : null, since: sim.state.tick, hour: sim.state.tick + 1e6, ...(i === 1 ? { over: true } : {}) }; });
    } else if (kind === 'shot') shoot(arg || String(shots + 1));
    else if (kind === 'film') for (let i = 0; i < nums[0]; i++) {
      if (i) run((nums[1] || 1) / (nums[0] - 1));
      shoot(String(shots + 1));
    } else if (kind === 'tell') console.log(arg, '=', JSON.stringify(new Function('sim', 'view', 'me', `return (${arg})`)(sim, view, me())));
    else throw new Error(`"${one}" needs a browser, or is no step (top of scripts/look.mjs)`);
  }
  note.close();
  const p = me();
  console.log(`seed ${sim.state.seed}, at ${p.pos.x.toFixed(0)},${p.pos.y.toFixed(0)} height ${p.z.toFixed(1)}, step ${sim.state.tick}`);
}
main().catch((e: unknown) => {
  console.log(String((e as Error).stack ?? e).split('\n').slice(0, 5).join('\n'));
  process.exit(1);
});
