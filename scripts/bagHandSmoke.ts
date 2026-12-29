// THE BAG IN HAND: it swings up low on the left clear of the middle, lies open under the pointer, sags with its load, takes what a click picks up by its weight, and the other hand points, carries and throws
import { CONTENT } from '../src/content';
import { HELD_BAG as S } from '../src/content/heldBag';
import { bagArt } from '../src/render/entities/bagArt';
import { ViewBag, type BagArms } from '../src/render/entities/viewBag';
import { armLook } from '../src/render/entities/viewArm';
import type { ViewFrame } from '../src/render/entities/viewFrame';
import type { BagView } from '../src/types';
import { check, failures, world } from './smokeKit';

const { me } = world();
const vm = CONTENT.viewmodel;
const look = armLook(me, vm.hands.arm);
const ARMS: BagArms = { hold: true, point: 1, busy: false };
const view = (o: Partial<BagView> = {}): BagView => ({ load: 0.2, things: [{ id: 'torch', x: 0.2, y: 0.5, count: 3, lit: false }, { id: 'bread', x: 0.8, y: 0.3, count: 1, lit: false }], pen: { x: 0.2, y: 0.1 }, away: false, carry: null, taking: null, touch: false, power: 0, threw: 0, ...o });
const frame = (bag: BagView | null): ViewFrame => ({ yaw: 0, pitch: 0, bob: 0, bobAmp: 0, eye: { x: 0, y: 0, z: 0 }, alpha: 0, dt: 1 / 60, time: 0, wind: { x: 0, y: 0 }, bag, place: () => ({ x: 0.3, y: 0.1, depth: 2, focal: 1 }) });
const light = { r: 0.1, g: 0.1, b: 0.1 };
const run = (b: ViewBag, v: BagView | null, secs: number, o: { aspect?: number; arms?: BagArms; each?: (t: number) => void } = {}): void => {
  for (let i = 0; i < Math.round(secs * 60); i++) {
    b.step(frame(v), o.aspect ?? 16 / 9, o.arms ?? ARMS, { x: 0, y: 0, z: 0 }, light, look, vm.hands, vm.focal);
    o.each?.(i / 60);
  }
};

const bag = new ViewBag();
let ready = -1;
run(bag, view(), 1.2, { each: (t) => { if (ready < 0 && bag.place && (bag.layout?.bag.open ?? 0) > 0.95) ready = t; } });
check('it is up and open within half a second', ready > 0.1 && ready < 0.5, `${ready.toFixed(2)} s`);
for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
  const b = new ViewBag();
  run(b, view(), 1.5, { aspect });
  const p = b.place;
  check(`at ${aspect.toFixed(2)} its inside lies in the left bottom of the view, clear of the middle`, !!p && p.x > -aspect / 2 && p.x + p.w < 0 && p.y > 0.03 && p.y + p.h < 0.5, JSON.stringify(p));
}
const l = bag.layout;
const p = bag.place;
const torches = l?.things.filter((t) => t.id === 'torch') ?? [];
check('a stack of three is seen as three', torches.length === 3);
const top = torches.at(-1);
const want = p ? { x: p.x + p.size / 2 + 0.2 * (p.w - p.size), y: p.y + p.size / 2 + 0.5 * (p.h - p.size) } : { x: 9, y: 9 };
check('  ... the top one lying where the pointer feels it', !!top && Math.hypot(top.x - want.x, top.y - want.y) < 0.012);
check('in the dark what is in it can still be made out', (l?.light.r ?? 0) >= S.dim);
check('both hands are there: one on the lip, one at the pointer', l?.hands.length === 2 && bag.hand01 > 0.95);
const hand = l?.hands[1];
check('  ... the fingertip near the pointer', !!hand && Math.hypot((hand.at.x * vm.focal) / hand.at.z - 0.2, (-hand.at.y * vm.focal) / hand.at.z - 0.1) < 0.12);

const y0 = l?.bag.y ?? 0;
const full = new ViewBag();
run(full, view({ load: 1 }), 2);
check('a full bag hangs lower and bulges', (full.layout?.bag.y ?? 0) > y0 + 0.015 && (full.layout?.bag.bulge ?? 0) > (l?.bag.bulge ?? 9));

run(bag, view({ carry: { id: 'bread', from: 0.05 }, power: 0.9, things: [{ id: 'torch', x: 0.2, y: 0.5, count: 3, lit: false }] }), 0.4);
const back = bag.layout?.hands[1]?.at.z ?? 0;
check('what it carries hangs at the pointer, in front of the bag', bag.layout?.over.some((t) => t.id === 'bread' && Math.hypot(t.x - 0.2, t.y - 0.1) < 0.01) === true);
let far = 0;
run(bag, view({ threw: 1, things: [] }), 0.3, { each: () => (far = Math.max(far, bag.layout?.hands[1]?.at.z ?? 0)) });
check('a throw is drawn back for and let fly', back < S.hand.z - 0.05 && far > S.hand.z + 0.15 && !bag.layout?.over.length, `${back.toFixed(2)} to ${far.toFixed(2)} m`);

run(bag, view(), 1);
const took = bag.onEvent({ type: 'handled', entity: me.id, how: 'take', x: 1, y: 0, z: 0, item: 'bread' }, me.id);
bag.onEvent({ type: 'pickup', player: me.id, item: 'bread', count: 1 }, me.id);
let flew = 0;
let dip = 0;
const calm = bag.layout?.bag.y ?? 0;
run(bag, view(), 0.6, { each: () => { flew += bag.layout?.over.length ? 1 : 0; dip = Math.max(dip, (bag.layout?.bag.y ?? 0) - calm); } });
check('a thing clicked in the world flies into the bag, and the bag gives under it', took && flew > 10 && dip > 0.001 && !bag.layout?.over.length, `${flew} frames, ${dip.toFixed(4)}`);
run(bag, view({ away: true }), 0.5);
check('over a window the hand is out of the way', bag.hand01 === 0 && bag.layout?.hands.length === 1);
check('  ... and the weapon stays down out of the way', bag.cleared > 0.95);
run(bag, view(), 0.5, { arms: { hold: false, point: -1, busy: false } });
check('with one arm left, that hand points and the bag hangs by its strap', bag.layout?.hands.length === 1 && bag.layout.hands[0]?.side === -1);
let shutAt = -1;
let low = 1;
run(bag, null, 0.8, { each: (t) => { if (bag.layout) low = Math.min(low, bag.layout.bag.open); else if (shutAt < 0) shutAt = t; } });
check('it is pulled shut, then drops away, and the hands are free', low < 0.35 && shutAt > 0 && shutAt < 0.6 && !bag.busy && bag.place === null, `${shutAt.toFixed(2)} s`);

const art = bagArt();
const seen = (px: Uint32Array): number => px.reduce((n, c) => n + (c ? 1 : 0), 0) / px.length;
check('its pictures are painted', seen(art.inside.px) > 0.35 && seen(art.front.px) > 0.3);
if (failures()) throw new Error(`${failures()} held bag check(s) failed`);
console.log('all held bag checks passed');
