import type { StatusDef, StatusId } from '../types';

export function status(p: Partial<StatusDef> & { name: string }): StatusDef {
  return { tags: [], cancels: [], blockedBy: [], every: [], move: 1, disables: false, panic: false, ...p };
}

/** Ongoing conditions. Each one can cancel or block others, tick effects and change movement. */
export const STATUSES: Record<StatusId, StatusDef> = {
  burning: status({
    name: 'Burning',
    tags: ['fire'],
    cancels: ['frozen', 'curled', 'snared'],
    blockedBy: ['wet'],
    every: [
      { ticks: 5, effects: [{ type: 'damage', amount: 2, kind: 'fire' }], at: 'self' },
      // Burning bodies set the ground they run through alight.
      { ticks: 8, effects: [{ type: 'heat', amount: 1 }], at: 'ground' },
    ],
    panic: true,
    light: { r: 1, g: 0.55, b: 0.2, radius: 5, flicker: 0.4 },
    tint: { r: 255, g: 140, b: 40 },
    motes: { fx: 'burningBody', rate: 18, rise: 1.5 },
  }),
  wet: status({ name: 'Soaked', tags: ['water'], weak: { shock: 2 }, conducts: 1, cancels: ['burning'], tint: { r: 140, g: 165, b: 215 }, motes: { fx: 'wetDrip', rate: 14, rise: -1 } }),
  chilled: status({ name: 'Chilled', tags: ['cold'], cancels: ['burning'], blockedBy: ['warmed'], move: 0.5, tint: { r: 150, g: 200, b: 255 }, motes: { fx: 'chilledBody', rate: 6, rise: -0.3 } }),
  /** Wet and chilled: stiff and helpless until it thaws; heat that catches breaks it free. */
  frozen: status({ name: 'Frozen', tags: ['cold'], cancels: ['wet', 'burning', 'chilled'], blockedBy: ['warmed'], move: 0, disables: true, still: true, tint: { r: 120, g: 200, b: 255 }, motes: { fx: 'frozenGlint', rate: 8, rise: 0 } }),
  /** Warm right through (a hot drink): cold cannot get a grip, and it shakes off a chill. */
  // Needs (rules.travel), everyone's: the mild stages slow stamina and healing; the worst ones hurt and drag the feet.
  hungry: status({ name: 'Hungry', tags: ['need'], rest: 0.7, mend: 0.6, lasting: true }),
  starving: status({ name: 'Starving', tags: ['need'], cancels: ['hungry'], rest: 0.4, mend: 0.3, move: 0.9, every: [{ ticks: 200, effects: [{ type: 'damage', amount: 1, kind: 'want' }], at: 'self' }], lasting: true }),
  tired: status({ name: 'Tired', tags: ['need'], rest: 0.6, mend: 0.8, lasting: true }),
  exhausted: status({ name: 'Exhausted', tags: ['need'], cancels: ['tired'], rest: 0.35, mend: 0.6, move: 0.8, lasting: true }),
  shivering: status({ name: 'Shivering', tags: ['need', 'cold'], rest: 0.7, mend: 0.6, move: 0.92, motes: { fx: 'chilledBody', rate: 2, rise: -0.3 }, lasting: true }),
  freezing: status({ name: 'Freezing', tags: ['need', 'cold'], cancels: ['shivering'], rest: 0.4, mend: 0.3, move: 0.75, tint: { r: 185, g: 210, b: 240 }, motes: { fx: 'chilledBody', rate: 6, rise: -0.3 }, every: [{ ticks: 60, effects: [{ type: 'damage', amount: 1, kind: 'want' }], at: 'self' }], lasting: true }),
  heartened: status({ name: 'Heartened', tags: ['cheer'], rest: 1.25, mend: 1.25, motes: { fx: 'cheer', rate: 1.5, rise: 0.4 } }),
  warmed: status({ name: 'Warmed', tags: ['warm'], cancels: ['chilled'], blockedBy: ['wet'], tint: { r: 255, g: 200, b: 150 }, motes: { fx: 'warmth', rate: 1.5, rise: 0.5 } }),
  winded: status({ name: 'Out of breath', tags: ['breath'] }),
  staggered: status({ name: 'Staggered', tags: ['stun'], move: 0.2, disables: true, motes: { fx: 'dizzy', rate: 14, rise: 0.2, top: true } }),
  quickened: status({ name: 'Quickened', tags: ['haste'], move: 1.35, tint: { r: 225, g: 220, b: 255 }, motes: { fx: 'haste', rate: 9, rise: 0.1 } }),
  // Sound held in: little of what the body does is heard, and it hears less itself.
  hushed: status({ name: 'Hushed', tags: ['hush'], quiet: 0.12, ears: 0.5, tint: { r: 196, g: 190, b: 226 }, motes: { fx: 'hushFall', rate: 4, rise: -0.25 } }),
  silenced: status({ name: 'Silenced', tags: ['hush'], cancels: ['hushed'], quiet: 0.12, ears: 0.3, mute: true, tint: { r: 150, g: 146, b: 184 }, motes: { fx: 'hushFall', rate: 12, rise: -0.4, top: true } }),
  // A cut-off limb bleeds a while; losing a leg leaves a limp.
  bleeding: status({ name: 'Bleeding', tags: ['wound'], every: [{ ticks: 10, effects: [{ type: 'damage', amount: 1, kind: 'cut' }], at: 'self' }], motes: { fx: 'blood', rate: 10, rise: -1 } }),
  lame: status({ name: 'Lame', tags: ['wound'], move: 0.55, limps: true, lasting: true }),
  // A limb badly hurt speaks up before it is lost (`limb.hurt` in content/gear.ts).
  dazed: status({ name: 'Dazed', tags: ['hurt'], move: 0.85, sway: 0.05, sight: 0.5, motes: { fx: 'dizzy', rate: 9, rise: 0.2, top: true } }),
  shaky: status({ name: 'Hurt arm', tags: ['hurt'], slows: 1.3, sway: 0.025, lasting: true }),
  // The weapon arm is gone: the other never learned the trade.
  wrongHand: status({ name: 'Wrong hand', tags: ['wound'], slows: 1.25, sway: 0.02, lasting: true }),
  limping: status({ name: 'Hurt leg', tags: ['hurt'], move: 0.8, limps: true, lasting: true }),
  /** Run down by something heavier: flat on the ground until they can get their feet under them. */
  floored: status({ name: 'Knocked flat', tags: ['down'], move: 0, disables: true }),
  /** Too much of a good thing: the ground swims. */
  giddy: status({ name: 'Swimming head', tags: ['drink'], move: 0.9, sway: 0.11, sight: 0.8, motes: { fx: 'dizzy', rate: 5, rise: 0.15, top: true } }),
  merry: status({ name: 'Merry', tags: ['cheer'], again: { status: 'giddy', ticks: 900 } }),
  mending: status({ name: 'Mending', tags: ['cheer'], every: [{ ticks: 10, effects: [{ type: 'heal', amount: 2.5 }], at: 'self' }], again: { status: 'giddy', ticks: 240 }, tint: { r: 255, g: 205, b: 190 }, motes: { fx: 'flush', rate: 6, rise: 0.5 } }),
  poisoned: status({
    name: 'Poisoned',
    tags: ['poison'],
    every: [{ ticks: 10, effects: [{ type: 'damage', amount: 2, kind: 'poison' }], at: 'self' }],
    move: 0.85,
    tint: { r: 140, g: 220, b: 90 },
    motes: { fx: 'sweetSweat', rate: 5, rise: 0.35 },
  }),
};
