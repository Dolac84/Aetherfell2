// Every creature hears the moments loud enough to reach it (rules.senses.loud, its kind's ears, muffled by walls and shut doors): `startle` brains bolt, others go to see what a noise they could not see was
import type { BrainDef, Entity, SimContext, SimEvent, TileInfo } from '../../types';
import { bodyOf, feelingOf, isCreature, soundShare, thingDef, wornWeight } from '../../content';
import { facingShare } from '../sight';
import { rouse } from '../rest';
import { overSurf } from '../surf';
import { called } from '../rally';

const heeds = new WeakMap<BrainDef, boolean>();
const heedful = (b: BrainDef): boolean => {
  let v = heeds.get(b);
  if (v === undefined) heeds.set(b, (v = b.behaviours.some((w) => w.do === 'heed')));
  return v;
};

/** Who made the noise (the striker, the struck, the walker). */
function makers(ev: SimEvent): number[] {
  const out: number[] = [];
  if ('entity' in ev && typeof ev.entity === 'number') out.push(ev.entity);
  if ('source' in ev && typeof ev.source === 'number') out.push(ev.source);
  if ('target' in ev && typeof ev.target === 'number') out.push(ev.target);
  return out;
}

/** Share of a moment that gets out past a hush on anyone in it (a silenced guard falls without a sound). */
function hush(ctx: SimContext, ev: SimEvent): number {
  let m = 1;
  for (const id of makers(ev)) m = Math.min(m, soundShare(ctx.content, ctx.state.entities.get(id)?.status ?? {}, 'quiet'));
  return m;
}

/** How far this moment carries (m): footsteps by the walker's speed, armour and the ground underfoot. */
function loudness(ctx: SimContext, ev: SimEvent): number {
  const S = ctx.content.rules.senses;
  if (ev.type === 'mood') return hush(ctx, ev) * (ev.cry ? ctx.content.rules.temper.cry.loud : ctx.content.rules.temper.loud[ev.mood]);
  const m = S.loud[ev.type] ?? 0;
  if (m <= 0) return m;
  // A thrown voice is nowhere near its owner: a hush on them does not hold it in.
  if (ev.type === 'voiceThrown') return m * ev.carry;
  const quiet = hush(ctx, ev);
  if (ev.type === 'chant') return m * ev.loud * quiet;
  if (ev.type !== 'footstep') return m * quiet;
  const e = ctx.state.entities.get(ev.entity);
  if (!e) return 0;
  const speed = Math.hypot(e.vel.x, e.vel.y) / S.step.pace;
  return quiet * Math.min(S.step.most, m * speed * (1 + wornWeight(ctx.content, e.worn) * S.step.worn) * (S.step.ground[ev.surface] ?? 1) * (e.actor?.crouch ? S.step.crouch : 1));
}

/** Keenest ears of any kind: how far round a noise listeners are looked for. */
const keenest = new WeakMap<object, number>();
function keenestEars(ctx: SimContext): number {
  let v = keenest.get(ctx.content.brains);
  if (v === undefined) keenest.set(ctx.content.brains, (v = Math.max(1, ...Object.values(ctx.content.brains).map((b) => b.senses.ears))));
  return v;
}

/** How far a noise `far` m loud carries to a listener with these ears at (x, y, z): cut by what stands between (rules.senses.through). */
export function heardReach(ctx: SimContext, far: number, ears: number, x: number, y: number, z: number, ev: { x: number; y: number }, ez: number): number {
  const { materials, rules } = ctx.content;
  const through = (stuff: TileInfo | null): number => rules.senses.through[materials[stuff?.material ?? '']?.sound ?? 'stone'] ?? 1;
  const reach = far * ears;
  const d = Math.hypot(x - ev.x, y - ev.y);
  if (d > reach) return 0;
  return reach * ctx.matter.muffle(ev.x, ev.y, ez, x, y, z, through, d / reach);
}

/** How near (m) the rest of a band are to the one hurt to be roused with it. */
const MATES = 14;

/** Hurt by someone it had not noticed (an arrow out of the trees): it knows which way that came from, and goes to see or makes off. */
function struck(ctx: SimContext, target: number, source: number, quiet: number): void {
  const o = ctx.state.entities.get(target);
  const by = ctx.state.entities.get(source);
  if (!o || !by || o === by || !isCreature(o) || o.faction === by.faction) return;
  const band = o.ai.band;
  // One of a band hurt: the others by it are after whoever did it too.
  for (const m of band === undefined ? [o] : ctx.query.near(o.pos.x, o.pos.y, MATES * quiet)) {
    if (!isCreature(m) || m.dead || m.ai.asleep || m.ai.band !== band || m.faction !== o.faction || m.ai.mode === 'attack' || m.ai.mode === 'chase' || m.ai.mode === 'spar') continue;
    m.ai.heard = { x: by.pos.x, y: by.pos.y, at: ctx.state.tick, hurt: true };
    m.ai.think = 0;
  }
}

/** Runs after every other system of the tick has had its say, so every noise of the tick is heard. */
export function startle(ctx: SimContext): void {
  const sides = ctx.state.factions;
  for (const ev of ctx.heard) {
    if (!('x' in ev) || !('y' in ev)) continue;
    if (ev.type === 'hit') struck(ctx, ev.target, ev.source, hush(ctx, ev));
    const loud = loudness(ctx, ev);
    if (loud <= 0) continue;
    const far = loud * overSurf(ctx, ev.x, ev.y);
    const who = makers(ev);
    const ez = ('z' in ev && typeof ev.z === 'number' ? ev.z : (ctx.state.entities.get(who[0] ?? -1)?.z ?? ctx.tiles.ground(ev.x, ev.y))) + 0.8;
    for (const o of ctx.query.near(ev.x, ev.y, far * keenestEars(ctx))) {
      if (!isCreature(o) || o.dead || o.ai.mode === 'fly') continue;
      // Its own blows and cries do not frighten it.
      if (who.includes(o.id)) continue;
      const brain = ctx.content.brains[thingDef(ctx.content, o.def).brain ?? ''];
      if (!brain) continue;
      const d = Math.hypot(o.pos.x - ev.x, o.pos.y - ev.y);
      const ears = brain.senses.ears * soundShare(ctx.content, o.status, 'ears');
      const eye = o.z + bodyOf(ctx.content, ctx.state.tick, o).height * 0.85;
      if (d > heardReach(ctx, far, ears, o.pos.x, o.pos.y, eye, ev, ez)) continue;
      if (o.ai.asleep) {
        // A sleeper hears less, minds no neighbour's step or stir, and is up to see about anything else.
        const kin = who.length > 0 && who.every((id) => ctx.state.entities.get(id)?.faction === o.faction);
        if (!kin && d <= heardReach(ctx, far, ears * ctx.content.rules.rest.ears, o.pos.x, o.pos.y, eye, ev, ez)) rouse(ctx, o, { x: ev.x, y: ev.y });
        continue;
      }
      if (called(ctx, o, ev)) continue;
      if (brain.startle !== undefined) {
        if (!o.ai.startled && d <= brain.startle) {
          o.ai.startled = { x: ev.x, y: ev.y };
          o.ai.think = 0;
        }
        continue;
      }
      if (!heedful(brain) || o.ai.mode === 'attack' || o.ai.mode === 'chase' || o.ai.mode === 'spar' || o.ai.mode === 'flee') continue;
      // Only noise someone makes is looked into (not a fire catching or thunder), and not its own side's, nor a step of someone it does not mind.
      const parties = who.map((id) => ctx.state.entities.get(id)).filter((e): e is Entity => !!e);
      if (!parties.length || parties.every((e) => e.faction === o.faction)) continue;
      if (ev.type === 'footstep' && parties.every((e) => feelingOf(sides, o, e) >= 0)) continue;
      const h = o.ai.heard;
      if (h && Math.hypot(h.x - ev.x, h.y - ev.y) < 4) {
        h.at = ctx.state.tick;
        continue;
      }
      // What it can see happen (ahead of it, nothing in the way) it already knows of; only the unseen draws it over.
      // A voice with nobody there to see is another matter.
      if (ev.type !== 'voiceThrown' && facingShare(ctx, o, brain.senses, ev.x, ev.y) >= 1 && ctx.matter.clearLine(o.pos.x, o.pos.y, eye, ev.x, ev.y, ez)) continue;
      o.ai.heard = { x: ev.x, y: ev.y, at: ctx.state.tick };
      o.ai.think = 0;
    }
  }
}
