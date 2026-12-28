// EYES THAT ADJUST: out of a cave the day dazzles and settles fast; into one it starts darker than it is and slowly opens past it;
// spell flashes, a look at the sky or a fire never pump the picture; night stays night. Runs the shader's own lines (gpuEyes.ts).
import { CONTENT } from '../src/content';
import { EYES_SHADER } from '../src/render/gpu/gpuEyes';
import { check, failures } from './smokeKit';

const E = CONTENT.eyes;
const js = EYES_SHADER.replace(/float (\w+)\(([^)]*)\)\s*\{/g, (_m, name: string, args: string) => `function ${name}(${args.replace(/float /g, '')}){`).replace(/\bfloat (\w+) =/g, 'const $1 =');
const fn = new Function(`const {exp, min, max} = Math, clamp = (x, a, b) => min(b, max(a, x));${js}\nreturn { eyesView, eyesUsed, eyesStops };`)() as Record<'eyesView' | 'eyesUsed' | 'eyesStops', (...a: number[]) => number>;

const DAY = -2.6, CAVE = -8.6, NIGHT = -7;
class Eyes {
  constructor(public view: number, public used = view) {}
  /** Look at something this bright for `s` seconds: stops brighter (+) or darker (-) than the plain picture at the end, and the furthest it strayed. */
  look(seen: number, s: number, fps = 60): { end: number; hi: number; lo: number } {
    let hi = -9, lo = 9, end = fn.eyesStops(this.used, this.view);
    for (let t = 0; t < s - 1e-6; t += 1 / fps) {
      this.view = fn.eyesView(this.view, seen, 1 / fps);
      this.used = fn.eyesUsed(this.used, this.view, 1 / fps);
      end = fn.eyesStops(this.used, this.view);
      hi = Math.max(hi, end);
      lo = Math.min(lo, end);
    }
    return { end, hi, lo };
  }
}
const f = (x: number): string => x.toFixed(2);

const out = new Eyes(CAVE);
const flash = out.look(DAY, 0.8), after = out.look(DAY, 4);
check('stepping out of a cave dazzles', flash.hi > 0.8, `${f(flash.hi)} stops`);
check('  ... and is over in a few seconds, leaving the plain day', Math.abs(after.end) < 0.05, f(after.end));

const into = new Eyes(DAY);
const first = into.look(CAVE, 1), later = into.look(CAVE, 4), long = into.look(CAVE, 25);
check('going into a cave starts darker than it is', first.lo < -0.7, f(first.lo));
check('  ... still opening up after five seconds', later.end < -0.1 && later.end > first.lo, f(later.end));
check('  ... until you see a little more than before', long.end > 0.2 && long.end <= E.opened.gain, f(long.end));

const dark = new Eyes(CAVE);
const calm = dark.look(CAVE, 1).end;
const bolt = dark.look(-2, 0.2);
check('a spell going off in the dark does not pump the picture', bolt.hi - calm < 0.6 && dark.look(CAVE, 0.6).lo - calm > -0.15, `${f(calm)} -> ${f(bolt.hi)}`);
const torch = new Eyes(CAVE).look(CAVE + 1.2, 10);
check('a torch lit in the dark never dazzles nor darkens', torch.hi <= E.opened.gain && torch.lo > 0, `${f(torch.lo)}..${f(torch.hi)}`);
const sky = new Eyes(DAY).look(DAY + 1.2, 3), shade = new Eyes(DAY).look(DAY - 1.2, 3);
check('by day a look at the sky or into shade changes nothing', [sky.hi, sky.lo, shade.hi, shade.lo].every((x) => Math.abs(x) < 0.01), '');
const night = new Eyes(NIGHT).look(NIGHT, 30).end;
check('night stays night: eyes used to it never make up a stop of the dark', night >= 0 && night < 0.5, f(night));
const slow = new Eyes(DAY), fast = new Eyes(DAY);
check('the same at 20 frames a second as at 144', Math.abs(slow.look(CAVE, 3, 20).end - fast.look(CAVE, 3, 144).end) < 0.05, '');
if (failures()) throw new Error(`${failures()} eyes check(s) failed`);
console.log('all eyes checks passed');
