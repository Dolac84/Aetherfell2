// The held item in first person: its picture warped along the swing paths, sheathing, trail, impact flash and flame.
import { type BagPlace, type Entity, type HandPose, type SimEvent, type SimState, type SwingDir, type ViewmodelDef } from '../../types';
import { CONTENT, actorHandling, aimAngle, chargeTicks, dirAngle, handsOf, heldLight, itemDef, lookDrag, offHanded, spellFor, thingDef, thrustShare } from '../../content';
import type { Env, LightMap } from '../lighting';
import type { Surface } from '../vfx/glow';
import { VIEW_ART, heldSprite, warpPoints } from './spriteWarp';
import { ViewStains } from './viewStains';
import { drawHeld, handLight, projectWarp, heldWarp } from './viewHeld';
import { ViewBag, type BagLayout } from './viewBag';
import type { WarpPoints } from './spriteWarp';
import { ViewKick } from './viewKick';
import { ViewInertia } from './viewInertia';
import { ViewHands } from './viewHands';
import type { ViewDeeds } from './viewDeed';
import type { Lunge } from './viewLunge';
import { HAND_FEEL } from '../../content/handDeeds';
import { ViewRunes, type RuneLayout } from './viewRunes';
import { armLook } from './viewArm';
import { ViewSwap } from './viewSwap';
import { ViewWork } from './viewWork';
import { ViewSwingFx, type SwingColours } from './viewSwingFx';
import { ViewBreath } from './viewBreath';
import { itemWorldSize } from './itemArt';
import { ViewBow } from './viewBow';
import { ViewMotes } from './viewFx';
import { ViewFlame } from './viewFlame';
import { fromHand, mix, sideOf, smooth, toHand, type Pose3 } from './viewPose';
import { PoseMover, arcAt, arcFor, edgeAt, strikePose, throughPose, throughShare, type SwingStart } from './viewCut';
import { ViewGrip } from './viewGrip';
import { ViewBite } from './viewBite';
import { ViewFists, mirrored, poseOf } from './viewFists';
import type { ViewFrame } from './viewFrame';
import { mirrorFrame, mirrorSelf, mirrorSurface } from './viewMirror';

/**
 * The item in your hand: its flat item picture (itemArt.ts), tilted, foreshortened, slanted and
 * tapered by the swing's pose so it reads as 3D motion (spriteWarp.ts), with a swing trail, hit
 * flashes and sparks. One animation for every held item, torches included. All numbers are in
 * content/viewmodel.ts; the flame (viewFlame.ts) from the item's light and content/viewmodel.ts `flame`, sparks from the world's effect table.
 */

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export type { ViewFrame } from './viewFrame';

type ScreenPt = { x: number; y: number };

export class ViewModel {
  private readonly pts: WarpPoints = { tip: { x: 0, y: 0 }, mid: { x: 0, y: 0 }, hand: { x: 0, y: 0 } };
  private readonly motes = new ViewMotes();
  private readonly fire = new ViewFlame();
  /** The pose being shown (settles toward where the hand should be), and where the current swing set off from. */
  private readonly armed = new PoseMover();
  private readonly fists = new ViewFists();
  private mover = this.armed;
  private start: SwingStart | null = null;
  private swingAngle: number | null = null;
  private swingT = 0;
  /** While winding up: where on the path the hand is drawn back to, and how far into the wind-up it is (0..1). */
  private aimS = 0;
  private drawn = 0;
  /** Remembered tip and ribbon-start positions on screen, newest last. */
  private readonly fx = new ViewSwingFx();
  /** Whether this swing has been let go yet, and seconds since the hand last stopped following through. */
  private let = false;
  private homeT = 9;
  private homeX = 0;
  private readonly light = new Float32Array(3);
  private readonly kick = new ViewKick();
  private readonly inertia = new ViewInertia();
  private readonly hands = new ViewHands();
  private readonly runes = new ViewRunes();
  private readonly bow = new ViewBow();
  private readonly bag = new ViewBag();
  private readonly moved = { x: 0, y: 0, z: 0 };
  /** How much of the walk's bob the hand shows: none mid-swing, eased back after. */
  private walkMix = 1;
  private swimMix = 0;
  private readonly breath = new ViewBreath();
  private readonly swap = new ViewSwap();
  private readonly work = new ViewWork();
  private swayX = 0;
  private swayY = 0;
  private lastYaw = 0;
  private lastPitch = 0;
  private away = false;
  /** The tool out for the craft under way. */
  private tool: string | null = null;
  private tipSpeed = 0;
  private lastTip: { x: number; y: number } | null = null;
  private lastWeapon: string | null | undefined = undefined;
  private readonly stains = new ViewStains();
  private readonly grip = new ViewGrip();
  private readonly bite = new ViewBite();
  /** With one arm left: how far what it holds is down out of the way of its other work (0..1). */
  private laid = 0;
  private flipped = false;
  /** The runebook, drawn once the mirror image is done: it was never in the weapon hand. */
  private book: (() => void) | null = null;

  /** Where the thing held was last drawn (screen px): the hand on it, its far end, and the line it points along (a set arrow's, for a bow). */
  get trace(): { hand: ScreenPt; tip: ScreenPt; line: [ScreenPt, ScreenPt] } {
    const hand = this.pts.hand ?? this.pts.mid;
    const b = this.bow.seen;
    return { hand, tip: this.pts.tip, line: b.arrow ? [this.bow.place(b.nock), this.bow.place(b.point)] : [hand, this.pts.tip] };
  }

  /** Remembers blows you land so the next frames can flash, throw sparks and kick the weapon. */
  onEvent(e: SimEvent, state: SimState, localId: number | null, lag = 0): void {
    if (localId === null) return;
    const me = state.entities.get(localId);
    if (!me?.actor) return;
    this.stains.onEvent(e, state, localId);
    const ring = this.bite.onEvent(e, state, localId)?.ring ?? 1;
    // Only your own swings ring the item (a hit with a way of swinging); a thrown thing landing or breaking does not.
    if (e.type === 'hit' && e.source === localId && e.dir) {
      // Heavier blows (longer hitstop) ring harder.
      this.kick.landed(clamp((e.power ?? 0) + Math.min(0.6, e.damage / 40) + (e.hold ?? 0) * 0.08, 0, 1.4) * ring);
    } else if (e.type === 'hit' && e.target === localId && (e.blocked || e.parried)) {
      this.kick.caught(e, me.angle);
    } else if (e.type === 'placed' && e.entity === localId && !e.course) {
      this.kick.setDown();
    } else if (e.type === 'strike' && e.source === localId) {
      this.kick.landed(clamp(e.power, 0, 1.2) * ring);
    } else if (e.type === 'thrown' && state.entities.get(e.entity)?.thrownBy === localId) {
      this.swap.onThrown();
    } else if (this.bag.onEvent(e, localId)) {
      return;
    } else if (e.type === 'spellCast' || e.type === 'fizzle' || e.type === 'consumed' || e.type === 'pickup') {
      this.hands.onEvent(e, localId, CONTENT.viewmodel.hands);
    } else if (e.type === 'handled' && e.entity === localId) {
      this.hands.deeds.handled(e, lag);
    } else if (e.type === 'crafted' && e.entity === localId) {
      const made = CONTENT.recipes[e.recipe]?.makes.item;
      if (made) this.hands.deeds.made(made);
    } else if (e.type === 'equip' && e.entity === localId) {
      this.fx.clear();
      this.lastTip = null;
      this.swap.onEquip(e, this.lastWeapon);
    }
  }

  draw(vp: Surface, e: Entity, env: Env, lm: LightMap, f: ViewFrame): void {
    this.flipped = offHanded(CONTENT, e);
    Object.assign(this.moved, { x: 0, y: 0, z: 0 });
    if (!this.flipped) {
      this.paint(vp, e, env, lm, f, f);
      return this.carryBag(vp, e, env, lm, f);
    }
    const from = vp.warped?.length ?? 0;
    this.paint(vp, mirrorSelf(e), env, lm, mirrorFrame(f), f);
    mirrorSurface(vp, from);
    this.book?.();
    this.book = null;
    this.moved.x *= -1;
    this.carryBag(vp, e, env, lm, f);
  }

  /** The bag held open, whatever else the hands are at; it hangs by its strap when none is free for it. */
  private carryBag(vp: Surface, e: Entity, env: Env, lm: LightMap, f: ViewFrame): void {
    const p = e.player;
    if (!f.bag && !this.bag.busy) return;
    const arms = !p || p.downed > 0 || p.gliding ? 0 : handsOf(CONTENT, e);
    lm.sample(e.pos.x, e.pos.y, e.z + 1.4, this.light);
    const busy = this.hands.busy || !!e.actor?.sheet.channel || !!p?.climbing || e.actor?.holding != null || this.work.mix > 0.05;
    const vm = CONTENT.viewmodel;
    this.bag.step(f, vp.width / vp.height, { hold: arms > 1 && !p?.climbing, point: arms ? (this.flipped ? -1 : 1) : 0, busy }, this.moved, handLight(env, this.light, heldLight(CONTENT, e), f.time), armLook(e, vm.hands.arm), vm.hands, vm.focal);
  }

  /** `real`: the frame as it is, where `f` may be its mirror image. */
  private paint(vp: Surface, e: Entity, env: Env, lm: LightMap, f: ViewFrame, real: ViewFrame): void {
    const a = e.actor;
    const p = e.player;
    if (!a || !p) return;
    const arms = handsOf(CONTENT, e);
    const lone = arms < 2;
    if (p.downed > 0 || p.gliding || arms === 0) {
      // Out of the hands for now: when they come back, what is held rises in, and the turn made meanwhile is no swing.
      this.away = true;
      this.hands.deeds.drop();
      this.hands.meal.drop();
      this.lastYaw = f.yaw;
      this.lastPitch = f.pitch;
      return;
    }
    if (this.away) this.swap.raise();
    this.away = false;
    const vm = CONTENT.viewmodel;
    const W = vp.width;
    const H = vp.height;
    const dt = Math.max(0.0005, Math.min(0.1, f.dt));
    this.swap.step(dt, vm.stow.time, vm.fling.time);
    // A craft is done with its tool, whatever else was in the hand: down with that, up with the tool, and back.
    const tool = a.working ? this.work.tool(e) : this.work.mix > 0.05 ? this.tool : null;
    if (tool !== this.tool) {
      this.swap.change(this.tool ?? a.weapon);
      this.tool = tool;
      this.fx.clear();
      this.lastTip = null;
    }
    const shown = this.swap.shown(tool ?? a.weapon);
    const item = shown === null ? null : itemDef(CONTENT, shown) ?? null;
    if (a.weapon !== this.lastWeapon) {
      this.lastWeapon = a.weapon;
      this.fx.clear();
      this.lastTip = null;
    }
    const held = heldLight(CONTENT, e);
    const ch = CONTENT.rules.combat.charge;
    // A solid blow holds still for its hitstop.
    const frozen = (e.freeze ?? 0) > 0;
    const al = frozen ? 0 : f.alpha;
    this.bite.step(dt, frozen);

    // --- Where the hand is: along the swing's arc (content/viewmodel.ts), settling smoothly between poses.
    const mo = vm.motion;
    // How fast the view turns (radians/s): it drags the item behind it.
    const dyaw = Math.atan2(Math.sin(f.yaw - this.lastYaw), Math.cos(f.yaw - this.lastYaw)) / dt;
    const dpit = (f.pitch - this.lastPitch) / dt;
    this.lastYaw = f.yaw;
    this.lastPitch = f.pitch;
    // A launcher is held and drawn its own way (content/viewmodel.ts `shoot`), never swung along an arc.
    const bow = item?.weapon?.shoots;
    const ga = a.guardAngle;
    const gp = a.guard && ga !== null && ga !== undefined ? { ...vm.guard, x: vm.guard.x + Math.cos(ga) * vm.guardSide.x, y: vm.guard.y - Math.sin(ga) * vm.guardSide.y, roll: vm.guard.roll + Math.cos(ga) * vm.guardSide.roll } : vm.guard;
    const bare = !item;
    const sw = a.swing;
    const c = a.charge;
    // The way the look has been dragged since a blow began to be wound up.
    const d = c?.look ? lookDrag(c.look.yaw, c.look.pitch, f.yaw, f.pitch) : null;
    const wind = d ? Math.max(0, Math.min(1, (d.dist - ch.aimRadius) / Math.max(1e-3, mo.windReach))) : 0;
    const fists = this.fists;
    if (fists.pick(!bare || lone ? null : sw ? sw.angle : c ? (d && wind > 0 ? d.angle : c.angle) : null, vm.punch)) {
      this.homeT = 9;
      this.start = null;
    }
    this.mover = bare ? fists.mover : this.armed;
    const moves = bare ? vm.punch : vm;
    const stand = poseOf(a.guard ? vm.punch.guard : vm.punch.rest);
    // It rests by the view's right edge; a narrower view brings that edge in.
    if (!a.guard) stand.x *= sideOf(W, H);
    if (bare) fists.wait(vm.punch, stand, vm, dt);
    const rest = bare ? (fists.left ? poseOf(vm.punch.low) : stand) : fromHand(a.guard && !bow ? gp : item?.look?.hangs ? vm.hangs : vm.rest);
    if (!a.guard && !bare) rest.x *= sideOf(W, H);
    let set: number | null = null;
    let drawn: number | null = null;
    let strain = 0;
    const move = this.mover;
    let edge: readonly [number, number, number] = a.guard ? vm.edge.guard : vm.edge.rest;
    // Heavier things are slower to come home, as they are to swing.
    const slow = clamp(item?.weapon?.speed ?? 1, 0.8, 1.6);
    let shake = 0;
    let glow = 0;
    if (bow && (sw || c)) {
      this.start = null;
      this.aimS = 0;
      if (c) {
        const full = chargeTicks(CONTENT, actorHandling(CONTENT, thingDef(CONTENT, e.def), a.weapon), c.angle);
        set = Math.min(1, (c.t + al) / Math.max(1, bow.set));
        drawn = Math.max(0, Math.min(1, (c.t + al - bow.set) / Math.max(1, full - bow.set)));
        strain = c.full ? Math.min(1, 0.25 + (c.t + al - full) / 50) : 0;
      }
      move.pull(rest, mo.rest, 1, dt);
    } else if (sw) {
      const arc = arcFor(moves, bare ? fists.own(sw.angle) : sw.angle);
      // A new swing sets off from wherever the hand was.
      if (!this.start || sw.angle !== this.swingAngle || sw.t < this.swingT) {
        this.start = { pose: { ...(move.cur ?? rest) }, s0: mo.tap + (this.aimS - mo.tap) * this.drawn, drawn: this.drawn, u0: Math.min(0.9, (sw.t + al) / Math.max(1, sw.strikeAt)), t: 0 };
        this.let = false;
        this.bite.done();
      }
      this.swingAngle = sw.angle;
      this.swingT = sw.t;
      const at = sw.t + al;
      const after = (at - sw.strikeAt) / Math.max(1, sw.recover - sw.strikeAt);
      if (at >= sw.strikeAt && !this.let) {
        this.let = true;
        this.fx.release(vm);
      }
      const st = this.start;
      // A thrust, or a blow that met something, ends in view: it is given time to be seen; one gone past the edge comes home at once.
      const span = throughShare(vm, sw, this.bite.landed);
      st.t += frozen ? 0 : dt;
      if (at < sw.strikeAt) {
        const p1 = strikePose(vm, arc, st, at / Math.max(1, sw.strikeAt));
        move.lead(p1.pose, dt);
        edge = edgeAt(vm, arc, p1.sb);
        this.homeT = 0;
      } else if (after < span) {
        const p1 = throughPose(vm, arc, st, at - sw.strikeAt, after / span, sw.strikeAt, this.bite.met(sw.power));
        move.lead(p1.pose, dt);
        edge = edgeAt(vm, arc, p1.sb);
        this.homeT = 0;
      } else this.comeHome(rest, vm, slow, dt, bare);
      glow = sw.power * (1 - Math.min(1, sw.t / Math.max(1, sw.recover)));
    } else {
      this.bite.done();
      this.start = null;
      this.aimS = 0;
      this.drawn = 0;
      if (c) {
        // Winding up: the item stays pointed where the view looked when the blow began, so turning the view away
        // draws it back into the cut that turn will make (drawn further the longer it is held). Near the start look
        // (or turned straight up) it is the thrust's wind-up; turned further it leans all the way into the cut.
        // Toward a way it can really swing: a spear turned aside still stabs, and winds up to.
        const way = d && wind > 0 ? aimAngle(d.angle, item?.weapon?.swings) : c.angle;
        const arc = arcFor(moves, bare ? fists.own(way) : way, thrustShare(aimAngle(dirAngle('thrust'), item?.weapon?.swings)) > 0.5 ? wind : 1);
        const hd = actorHandling(CONTENT, thingDef(CONTENT, e.def), a.weapon);
        const full = chargeTicks(CONTENT, hd, c.angle);
        const frac = c.t <= ch.tap ? 0 : Math.min(1, (c.t + al - ch.tap) / Math.max(1, full - ch.tap));
        this.drawn = smooth((c.t + al) / 4);
        this.aimS = -mo.draw * frac;
        move.pull(mix(rest, arcAt(arc, this.aimS), this.drawn), mo.aim, 1, dt);
        edge = edgeAt(vm, arc, this.aimS);
        shake = mo.tremble * (frac * frac + (c.full ? 0.6 : 0));
        glow = c.full ? 0.6 + 0.4 * Math.sin((c.t + al) * 0.9) : frac * 0.35;
      } else {
        this.comeHome(rest, vm, slow, dt, bare, !!a.guard);
      }
    }
    this.hands.step(e, f, dt, vm.hands, lone || this.bag.busy || (!!bow && this.work.mix < 0.4), sideOf(W, H));
    // Changing what is held: down to the hip and the new thing back up.
    const low = f.swim && !sw && !c && !a.guard ? vm.swim.low : 0;
    this.swimMix += (low - this.swimMix) * (1 - Math.exp(-(low < this.swimMix ? vm.swim.up : vm.swim.ease) * dt));
    this.laid += ((lone && (this.hands.busy || !!a.sheet.channel) ? 1 : 0) - this.laid) * (1 - Math.exp(-vm.hands.follow * dt));
    const dip = Math.max(this.swap.dip, this.hands.deeds.both, lone ? smooth(Math.max(this.laid, this.runes.up01)) : 0, smooth(this.hands.climb), this.swimMix, smooth(this.runes.hand01), smooth(this.bag.cleared));
    // The bow goes down out of both hands' way for a craft or the runebook; the right hand's own place does not.
    const bowDip = Math.max(dip, smooth(Math.max(this.runes.up01, this.work.mix)));
    const down = bare ? poseOf(vm.punch.low) : fromHand(vm.stow.pose);
    const lowered = dip > 0 && !bow ? mix(move.cur ?? rest, down, dip) : { ...(move.cur ?? rest) };
    const pose: HandPose = toHand(bare && fists.left ? mirrored(lowered) : lowered);
    if (this.work.apply(pose, e, al, dt, vm.work)) {
      this.kick.knock(vm.work.ring);
      this.hands.deeds.lunge.jolt(vm.work.nod);
    }
    const plain = { ...pose };
    this.swap.fling(pose, vm.fling);
    // One arm out, the other shoulder back.
    const lean = sw || c ? 0 : this.hands.deeds.reaching;
    pose.x += HAND_FEEL.brace.x * lean;
    pose.y += HAND_FEEL.brace.y * lean;
    pose.z += HAND_FEEL.brace.z * lean;
    const base = { x: pose.x, y: pose.y, z: pose.z };
    const walk = Math.abs(Math.sin(f.bob));
    // Walking bobs the hand in a figure of eight (faded out while swinging, never cut); breathing lifts it, more when winded.
    this.walkMix += ((sw || c || a.working ? 0 : 1) - this.walkMix) * (1 - Math.exp(-vm.bobFade * dt));
    const bob = f.bobAmp * this.walkMix;
    pose.y += (walk - 0.4) * vm.sway.walk * bob + this.breath.step(dt, a.sheet.stamina / Math.max(1, a.sheet.maxStamina), vm.sway) * this.walkMix;
    pose.x += Math.sin(f.bob) * vm.sway.walk * 0.6 * bob;
    this.inertia.apply(pose, f.eye, f.yaw, dt, vm.inertia);
    // Turning the view drags the item behind it, then it catches up.
    const catchUp = 1 - Math.exp(-vm.sway.follow * dt);
    this.swayX += (clamp(dyaw * 0.012 * vm.sway.turn, -0.07, 0.07) - this.swayX) * catchUp;
    this.swayY += (clamp(-dpit * 0.012 * vm.sway.turn, -0.05, 0.05) - this.swayY) * catchUp;
    pose.x += this.swayX;
    pose.y += this.swayY;
    pose.roll += this.swayX * 2;
    const moved = { x: pose.x - base.x, y: pose.y - base.y, z: pose.z - base.z };
    Object.assign(this.moved, moved);
    // A blow rings through it (spring), and a held-still blow trembles.
    this.kick.apply(pose, dt);
    const buzz = frozen ? this.bite.hold(pose, true, sw?.angle ?? 0) || 0.006 : shake;
    if (buzz) {
      pose.x += Math.sin(f.time * 90) * buzz;
      pose.y += Math.cos(f.time * 77) * buzz;
    }

    // --- Pose to picture: the same flat sprite, tilted and foreshortened so it reads as 3D.
    const light = this.light;
    lm.sample(e.pos.x, e.pos.y, e.z + 1.4, light);
    const metres = shown ? Math.max(1, itemWorldSize(itemDef(CONTENT, shown))) : 1;
    const warp = heldWarp(vm, W, H, pose, metres, env, light, held, glow, f.time);
    const line = fromHand(pose);
    this.grip.turn({ x: line.dx, y: line.dy, z: line.dz }, edge, vm, dt);
    this.grip.roll = pose.roll;
    const gx = warp.x;
    const gy = warp.y;
    const pts = this.pts;
    pts.tip.x = pts.mid.x = gx;
    pts.tip.y = pts.mid.y = gy;
    if (bare) {
      // The knuckles stand for a point.
      const z = Math.max(0.1, pose.z + line.dz * vm.hands.size);
      if (pts.hand) Object.assign(pts.hand, pts.mid);
      pts.tip.x = W / 2 + ((pose.x + line.dx * vm.hands.size) * vm.focal * H) / z;
      pts.tip.y = H / 2 - ((pose.y + line.dy * vm.hands.size) * vm.focal * H) / z;
    }
    this.stains.step(shown, dt, env.rain * (1 - env.snow) > 0 && env.open, !!f.swim);
    const sprite = item && shown !== null && !bow ? this.stains.sprite(shown, heldSprite(shown, item)) : null;
    if (sprite) projectWarp(warp, sprite, pose, vm, H, metres, this.grip);
    const tx = (): number => pts.tip.x;
    const ty = (): number => pts.tip.y;
    // Measure first (the trail is painted under the item), then paint the item.
    if (sprite) warpPoints(sprite, warp, pts);
    // How fast the tip moves, in screen heights per second.
    if (sprite && this.lastTip) this.tipSpeed += (Math.hypot(tx() - this.lastTip.x, ty() - this.lastTip.y) / H / dt - this.tipSpeed) * (1 - Math.exp(-22 * dt));
    else this.tipSpeed = 0;
    if (sprite && this.lastTip) this.bite.fling(this.motes, tx(), ty(), (tx() - this.lastTip.x) / dt, (ty() - this.lastTip.y) / dt, H);
    this.lastTip = sprite ? { x: tx(), y: ty() } : null;
    if (frozen) this.tipSpeed *= 0.5;

    // --- The sweep behind a fast blade, under the item. A spell soaked into the weapon colours it and clings to the blade.
    const tr = vm.trail;
    // Only the blow leaves a sweep: the quick way home is no cut.
    if (!sw || this.homeT > 0) this.fx.clear();
    const strength = clamp((this.tipSpeed - tr.from) / tr.from, 0, 1) * tr.strength * (frozen ? 0.5 : 1);
    const brand = e.actor?.brand ? spellFor(CONTENT, e.actor.brand.spell)?.look.motes : undefined;
    const colours: SwingColours = { tint: item?.weapon?.tint, brand, flame: held?.flame ? { g: held.g ?? 0.6, b: held.b ?? 0.3 } : null };
    if (sprite) this.fx.push(pts.tip, pts.hand ?? pts.mid, f.time, vm, this.bite.smear());
    this.fx.under(vp, strength, colours, vm, this.bite.colour());

    // --- The item itself, and the hand closed round it (warmed by its flame, which is drawn after).
    const look = armLook(e, vm.hands.arm);
    if (sprite) drawHeld(vp, sprite, warp, pts, pose, item, shown ?? '', look, vm, this.grip, dt);
    else this.grip.reset();
    if (bow && shown !== null) {
      const arrow = a.inventory.find((st) => st.count > 0 && itemDef(CONTENT, st.id)?.ammo === bow.ammo)?.id ?? null;
      const w = { x: pose.x - plain.x, y: pose.y - plain.y, z: pose.z - plain.z, roll: pose.roll - plain.roll };
      this.bow.draw(vp, { bow: shown, arrow, set, drawn, strain, loosed: !!sw, guard: !!a.guard, busy: !!a.sheet.channel || this.hands.busy, moved: w, dip: bowDip, look, r: warp.r, g: warp.g, b: warp.b, dt, time: f.time }, vm);
      const seen = this.bow.seen;
      Object.assign(pts.mid, this.bow.place(seen.grip));
      if (pts.hand) Object.assign(pts.hand, pts.mid);
      Object.assign(pts.tip, this.bow.place(seen.top));
    } else this.bow.reset();

    // --- Light on top: the flame and its glow, a charged item's gleam.
    if (sprite && held?.flame) this.fire.paint(vp, pts.tip.x, pts.tip.y, warp.side / VIEW_ART, ((H / 200) * warp.side) / (H * 0.65), held, vm.flame, f.time, dt);
    else this.fire.reset();
    if ((sprite || bow) && brand) this.motes.brand(vp, pts.mid, pts.tip, brand, f, dt, H);
    const kick = this.kick;
    const flash = kick.flash > 0 && (sprite || shown === null) ? kick.flash / Math.max(0.01, vm.impact.flash) : 0;
    if (sprite || flash > 0) this.fx.over(vp, pts.tip, pts.hand ?? pts.mid, sprite ? glow : 0, flash, kick.flashPower, colours, vm, dt);
    kick.flash = Math.max(0, kick.flash - dt);
    // Bare hands (nothing held, not hauling something in both arms), and the other hand raised to gather a spell.
    const free = bare && a.holding == null;
    const here = fromHand(pose);
    // At a craft the bow is out of the way and the right hand comes up to work in its stead.
    const crafting = bow && this.work.mix > 0.05 ? { ...stand, x: here.x, y: here.y - 0.5 * (1 - smooth((this.work.mix - 0.05) / 0.85)), z: here.z } : null;
    const idle = lone ? null : fists.idle;
    const aside = idle ? { ...idle, x: idle.x + moved.x, y: idle.y + moved.y - dip * 0.5, z: idle.z + moved.z } : null;
    this.hands.draw(vp, { right: free ? (fists.left ? aside : here) : crafting, left: free ? (fists.left ? here : aside) : null, swapped: lone || this.bag.busy || (!!bow && this.work.mix < 0.4), lone, guard: !!a.guard, work: this.work.mix, piece: this.work.piece(e, vm.work), climbing: !!p.climbing, eyeZ: f.eye.z, book: this.runes.busy, channel: a.sheet.channel ?? null, motes: this.motes, moved, look, r: warp.r, g: warp.g, b: warp.b, dt, time: f.time }, vm.hands, vm.focal);
    const book = (by: typeof moved): void => this.runes.draw(vp, e, real, vm.hands, vm.focal, warp, by, look, lone ? (this.flipped ? 'left' : 'right') : null);
    if (this.flipped) this.book = () => book({ ...moved, x: -moved.x });
    else book(moved);
    this.motes.fx(vp, dt, H);
  }

  /** How far the body behind the hands carries the eye (m, rad): the renderer moves the view by it. */
  get lunge(): Readonly<Lunge> {
    const l = this.hands.deeds.lunge.at;
    return this.flipped ? { ...l, yaw: -l.yaw, roll: -l.roll } : l;
  }

  /** Where the free hand is and what it is after, for the judge. */
  get deed(): ViewDeeds['seen'] {
    return this.hands.deeds.seen;
  }

  /** The bag held open this frame, for vfx/bagSheet.ts, and where its inside lies on screen, for the pointer. */
  get bagLayout(): BagLayout | null {
    return this.bag.layout;
  }
  get bagPlace(): BagPlace | null {
    return this.bag.place;
  }

  /** The runes drawn in the air this frame, for vfx/runeSheet.ts. */
  get runeLayout(): RuneLayout | null {
    return this.runes.layout;
  }

  /** Back to `rest` after a blow, round under the view (going back along the cut would read as the arm bouncing), or simply to it. */
  private comeHome(rest: Pose3, vm: ViewmodelDef, slow: number, dt: number, bare: boolean, guard = false): void {
    const mo = vm.motion;
    const k = (this.homeT * mo.home.rate) / (slow * Math.PI * 2 * mo.homeward);
    if (this.homeT === 0) this.homeX = this.mover.cur?.x ?? rest.x;
    this.homeT += dt;
    if (guard || k >= 1.6) this.mover.pull(rest, guard ? mo.aim : mo.rest, 1, dt);
    else this.mover.pull(k < 1 ? { ...rest, x: this.homeX + (rest.x - this.homeX) * smooth(k * 1.5 - 0.5), y: rest.y - Math.sin(Math.PI * k) * mo.under * (bare ? mo.bare : 1) } : rest, mo.home, slow, dt);
  }
}

export type { SwingDir };
