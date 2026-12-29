// Sounds of bodies and blows: steps, swings, strikes, hits, deaths, voices, spells, traps, frost, breakage, gear (split from gameAudio.ts)
import { TICK_RATE, type DamageKind, type Entity, type SimEvent, type SimState, ungraded } from '../types';
import { bladesOn } from '../content/tallGrass';
import { TILES } from '../content/tiles';
import { handTaken } from '../content/picking';
import { CONTENT, itemDef, rainAt, thingDef, spellFor } from '../content';
import { brush, burstSpell, castSpell, creak, cry, effectBurst, crowded, fatigue, hashString, individual, jit, heldFast, lutePhrase, nockArrow, personVoice, pluck, rustle, scythe, rint, rnd, speak, speciesVoice, step, strike, swing, twang } from './sfx';

import { LIVING_SOUNDS, webCaught } from './sfx/deepCalls';
import type { Struck, SwingOpts } from './sfx';
import { bookOpens, bookShuts } from './bookSounds';
import { clink } from './poseSounds';
import { asGround, asItem, asStuff, asWall, treadOn } from './struck';
import { gaitOf } from './gait';
import type { GameAudio } from './gameAudio';

/** What a body strikes and parries with, as it sounds; a bare hand or a beast's is `or`. */
const wielded = (o: Entity | undefined, or: string): Struck | string => (o?.actor?.weapon ? asItem(o.actor.weapon) : or);

/** How the thing in its hand cuts the air: its own note, its nicks, how thin its edge is. */
function edgeOf(o: Entity | undefined): Pick<SwingOpts, 'own' | 'worn' | 'edge'> {
  const id = o?.actor?.weapon;
  if (!id) return { own: o?.id ?? 0, edge: 0 };
  const it = itemDef(CONTENT, id);
  return { own: hashString(ungraded(id).replace(/@.*$/, '')), worn: asItem(id).worn, edge: it?.weapon?.kind === 'cut' ? 1 : it?.weapon?.kind === 'pierce' ? 0.5 : 0 };
}

/** Plays this event's sound if it is one of these; false when it is not. */
export function bodySounds(a: GameAudio, ev: SimEvent, state: SimState, localId: number | null): boolean {
  const e = a.e;
  if (!e) return false;
  const t = e.now;
  switch (ev.type) {
    case 'footstep': {
      const out = a.at(ev.x, ev.y, 30, state.entities.get(ev.entity)?.z, 0.5);
      if (!out) break;
      const ent = state.entities.get(ev.entity);
      const def = ent ? thingDef(CONTENT, ent.def) : null;
      const mass = def?.body.mass ?? 70;
      const foot: 0 | 1 = a.foot.get(ev.entity) === 1 ? 0 : 1;
      a.foot.set(ev.entity, foot);
      if (a.foot.size > 512) a.foot.clear();
      const rain = rainAt(CONTENT.sky, state.weather, ev.x, ev.y, ent?.z) * 0.6;
      const wet = a.tiles ? Math.max(a.tiles.wet(ev.x, ev.y), rain) : rain;
      const under = a.tiles ? treadOn(state, a.tiles, ev.x, ev.y, ent?.z ?? a.tiles.ground(ev.x, ev.y)) : undefined;
      const ground = under ? asGround(under, a.matter, ev.x, ev.y, ent?.z ?? a.tiles?.ground(ev.x, ev.y) ?? 0) : ev.surface;
      // Running feet land harder than walking ones; no speed known (not yet synced) reads as a walk.
      const speed = ent ? Math.hypot(ent.vel.x, ent.vel.y) : 0;
      const pace = speed > 0.3 ? speed / (def?.actor?.speed ?? 4) : 1;
      step(e, out, t, ground, { level: (ev.entity === localId ? 0.09 : 0.06) * (ent?.actor?.crouch ? CONTENT.rules.senses.step.crouch : 1), mass, wet, foot, pace, ...gaitOf(ent) });
      clink(e, out, t, ent, pace);
      const grass = a.tiles ? bladesOn(a.tiles.kind(ev.x, ev.y)) : undefined;
      if (grass?.hides && Math.abs((ent?.z ?? 0) - (a.tiles?.ground(ev.x, ev.y) ?? 0)) < grass.tall[1]) brush(e, out, t, 0.05 * Math.min(1.5, pace) * (ent?.actor?.crouch ? 0.5 : 1) * Math.min(1.4, Math.sqrt(mass / 70)), grass.drier);
      break;
    }
    case 'swing': {
      const out = a.at(ev.x, ev.y, 30, state.entities.get(ev.entity)?.z);
      if (!out) break;
      const ent = state.entities.get(ev.entity);
      const w = a.weaponOf(ent);
      const mine = ent?.player !== undefined;
      // A wound-up blow is a deeper, louder whoosh.
      swing(e, out, t, { reach: (w?.reach ?? 1.4) * (1 + ev.power * 0.5), speed: (w?.speed ?? 1) * (1 - ev.power * 0.35), level: (mine ? 0.14 : 0.08) * (1 + ev.power * 0.8), ...edgeOf(ent) });
      // The swinger's own voice: a grunt of effort, a snarl, louder the harder the blow was wound up.
      if (Math.random() < 0.35 + ev.power * 0.5) a.say(ent, 'attack', (mine ? 0.5 : 0.9) * (0.7 + ev.power * 0.5), 30);
      break;
    }
    case 'loose': {
      const out = a.at(ev.x, ev.y, 40, ev.z);
      if (out) twang(e, out, t, ev.power, ev.ammo, ev.entity === localId ? 0.09 : 0.07);
      break;
    }
    case 'tune': {
      const out = a.at(ev.x, ev.y, 34, ev.z);
      const secs = CONTENT.rules.tunes.phrase / TICK_RATE;
      if (out) lutePhrase(e, out, t, a.keyRoot, Math.floor(state.tick / CONTENT.rules.tunes.phrase), ev.entity, secs, ev.entity === localId ? 0.06 : 0.075);
      break;
    }
    case 'bookRaised': {
      const out = a.at(ev.x, ev.y, 14, ev.z);
      if (out) bookOpens(e, out, t, ev.entity === localId ? 0.15 : 0.11);
      break;
    }
    case 'bookShut': {
      const out = a.at(ev.x, ev.y, 20, ev.z);
      if (out) bookShuts(e, out, t, ev.runes, ev.entity === localId ? 0.3 : 0.22);
      break;
    }
    case 'charge': {
      const out = a.at(ev.x, ev.y, 25, state.entities.get(ev.entity)?.z);
      if (!out) break;
      const ent = state.entities.get(ev.entity);
      if (ev.stage === 'start' && ent?.actor?.weapon && itemDef(CONTENT, ent.actor.weapon)?.weapon?.shoots) {
        // The arrow is heard as the hand brings it and sets it; then the stave is drawn, wood and string creaking, slowing as it bends.
        const { ammo, set } = itemDef(CONTENT, ent.actor.weapon)?.weapon?.shoots ?? { ammo: '', set: 0 };
        const on = set / TICK_RATE;
        if (ent.actor.inventory.some((st) => st.count > 0 && itemDef(CONTENT, st.id)?.ammo === ammo)) nockArrow(e, out, t, 0.02, on * CONTENT.viewmodel.shoot.beats.seat, ev.entity === localId ? 0.035 : 0.02);
        creak(e, out, t + on, jit(0.7, 0.2), 0.022, jit(70, 0.2), 0.6);
      } else if (ev.stage === 'full') {
        // Fully wound: grip and leather creak under the strain.
        creak(e, out, t, jit(0.18, 0.2), 0.03, jit(90, 0.2), 1.3);
      } else if (ev.entity === localId) {
        e.burst(out, t, 0.12, 0.03, 'bandpass', jit(240, 0.15), { q: 2, to: 420, attack: 0.05 });
      }
      break;
    }
    case 'strike': {
      const out = a.at(ev.x, ev.y, 70, ev.z);
      if (!out) break;
      const m = CONTENT.materials[ev.material];
      const n = a.recent.hit(`strike:${Math.floor(ev.x)},${Math.floor(ev.y)}`, t, 0.3);
      const strength = Math.min(1, 0.35 + ev.power * 0.55) * fatigue(n);
      // The blow stops at the face of the stuff: what it struck, and how battered that is, lies a hand's breadth on.
      const from = state.entities.get(ev.source)?.pos ?? ev;
      const far = Math.hypot(ev.x - from.x, ev.y - from.y) || 1;
      const deep = { x: ev.x + (0.15 * (ev.x - from.x)) / far, y: ev.y + (0.15 * (ev.y - from.y)) / far };
      strike(e, out, t, a.wall(deep.x, deep.y, ev.z, TILES[ev.tile]), { strength, mass: 120 + (m?.hardness ?? 0.3) * 400, weapon: ev.weapon });
      if ((m?.hardness ?? 0) >= CONTENT.rules.combat.surface.spark && ev.weapon !== 'blunt') strike(e, out, t + 0.01, wielded(state.entities.get(ev.source), 'metal'), { strength: strength * 0.3, weapon: 'cut', damp: 0.8 });
      break;
    }
    case 'tileBroken': {
      const out = a.at(ev.x + 0.5, ev.y + 0.5);
      if (!out) break;
      const was = TILES[ev.tile];
      const mat = CONTENT.materials[was?.material ?? 'wood'];
      // Standing grass hisses as the edge goes through it, once for the whole swathe.
      const grass = bladesOn(ev.tile);
      if (grass?.hides) {
        scythe(e, out, t, 0.16 * fatigue(a.recent.hit('mown', t, 0.3)), grass.drier);
        break;
      }
      // Picked by a hand or a sickle, not smashed: a stem gives.
      if (ev.by !== undefined && handTaken(was)) {
        pluck(e, out, t, ev.by === localId ? 0.1 : 0.14, mat?.sound === 'wood');
        break;
      }
      strike(e, out, t, asWall(was, null, ev.x, ev.y), { strength: 1, mass: 200, breaks: true });
      break;
    }
    case 'hit': {
      const out = a.at(ev.x, ev.y, 70, ev.z, 1.3);
      if (!out) break;
      const target = state.entities.get(ev.target);
      const source = state.entities.get(ev.source);
      const tdef = target ? thingDef(CONTENT, target.def) : null;
      // Only melee blows carry a weapon sound; spells and falls already have their own.
      const near = source && target ? Math.hypot(source.pos.x - target.pos.x, source.pos.y - target.pos.y) < 4 : false;
      const kind: DamageKind | undefined = near ? a.weaponOf(source)?.kind : undefined;
      const n = a.recent.hit('hit', t, 0.4);
      const strength = Math.min(1, ev.damage / 20 + 0.2 + (ev.power ?? 0) * 0.25) * fatigue(n);
      if (ev.parried) {
        // Both blades ring, each in its own voice.
        strike(e, out, t, wielded(target, 'metal'), { strength: 0.9, mass: 14, weapon: 'cut' });
        strike(e, out, t + rnd(0.002, 0.012), wielded(source, 'metal'), { strength: 0.6, mass: 18 });
      } else if (ev.blocked) {
        strike(e, out, t, wielded(target, 'wood'), { strength: 0.5, mass: 30, weapon: kind });
      } else {
        strike(e, out, t, a.thing(target), { strength, weapon: kind });
        // The piece that turned it speaks too: plate clangs (an edge rings off it), leather slaps, cloth thuds.
        const am = ev.armour ? CONTENT.materials[ev.armour] : undefined;
        if (am) strike(e, out, t + 0.005, asStuff(ev.armour), { strength: strength * 0.8, mass: 4 + am.hardness * 10, weapon: ev.kind ?? kind });
        // Living things cry out when hurt (not every time, or a fight turns into a choir).
        if (target && (target.actor || tdef?.brain) && Math.random() < (ev.target === localId ? 0.5 : 0.75)) {
          a.say(target, 'hurt', ev.target === localId ? 0.6 : 1);
        }
      }
      break;
    }
    case 'death': {
      const out = a.at(ev.x, ev.y, 70, state.entities.get(ev.entity)?.z, 1.3);
      if (!out) break;
      const sp = thingDef(CONTENT, ev.def).speech;
      const v = sp ? null : speciesVoice(CONTENT, ev.def, thingDef(CONTENT, ev.def));
      if (sp) cry(e, out, t, personVoice(sp.voice, ev.entity), 'death', 1);
      else if (v) speak(e, out, t, individual(v, ev.entity), 'death', 1);
      if (v) e.burst(out, t + jit(0.05, 0.4), jit(0.3, 0.2), 0.12, 'lowpass', jit(220, 0.15));
      break;
    }
    case 'severed': {
      // A wet chop and a crack of bone, then the limb thudding down.
      const out = a.at(ev.x, ev.y, 70, ev.z);
      if (!out) break;
      e.burst(out, t, jit(0.09, 0.2), 0.16, 'bandpass', jit(1400, 0.15), { q: 1.2, to: 500 });
      e.burst(out, t + 0.01, 0.02, 0.12, 'highpass', jit(2500, 0.2), { q: 1.5 });
      strike(e, out, t + jit(0.35, 0.3), 'flesh', { strength: 0.4, mass: 8 });
      break;
    }
    case 'growl':
      if (ev.call) a.say(state.entities.get(ev.entity), 'call', 1.6, 90);
      else a.say(state.entities.get(ev.entity), 'growl', 1, 40);
      break;
    case 'spellCast': {
      const out = a.at(ev.x, ev.y, 70, state.entities.get(ev.entity)?.z);
      if (!out) break;
      const spell = spellFor(CONTENT, ev.spell);
      if (spell) castSpell(e, out, t, CONTENT, spell, ev.entity);
      break;
    }
    case 'spellBurst': {
      const out = a.at(ev.x, ev.y, 70, ev.z);
      if (!out) break;
      const spell = spellFor(CONTENT, ev.spell);
      if (spell) burstSpell(e, out, t, CONTENT, spell);
      break;
    }
    case 'switched': {
      // A lever thrown or a plate sinking: stone or iron knocking home, lower as it goes down, then the grind of what it works.
      const out = a.at(ev.x, ev.y);
      if (!out) break;
      strike(e, out, t, a.thing(state.entities.get(ev.entity)), { strength: ev.on ? 0.55 : 0.4, mass: ev.on ? 12 : 8, weapon: 'blunt' });
      e.burst(out, t + 0.08, jit(0.6, 0.2), 0.12, 'lowpass', jit(ev.on ? 260 : 340, 0.15), { to: 90, attack: 0.05 });
      break;
    }
    case 'living': {
      const out = a.at(ev.x, ev.y, ev.act === 'knock' ? 110 : 26, ev.z);
      if (out) LIVING_SOUNDS[ev.act](e, out, t);
      break;
    }
    case 'trapSprung': {
      const out = a.at(ev.x, ev.y);
      if (!out) break;
      // The click of the plate, then whatever the trap does (its effects, like a spell's burst).
      const trap = state.entities.get(ev.entity);
      const def = trap ? thingDef(CONTENT, trap.def) : null;
      if (def?.contact?.holds) {
        webCaught(e, out, t);
        break;
      }
      strike(e, out, t, a.thing(trap), { strength: 0.4, mass: 5, weapon: 'pierce' });
      if (def?.contact) effectBurst(e, out, t + jit(0.06, 0.3), CONTENT, def.contact.effects, def.contact.radius);
      else e.burst(out, t + 0.06, jit(1.1, 0.15), 0.4, 'lowpass', jit(600, 0.15), { to: 140, attack: 0.04 });
      break;
    }
    case 'froze': {
      const out = crowded(a, 'froze', t) ? null : a.at(ev.x + 0.5, ev.y + 0.5, 40);
      if (out) for (let i = rint(1, 4); i > 0; i--) e.burst(out, t + (i - 1) * rnd(0.03, 0.12), 0.04, 0.08, 'highpass', rnd(3000, 5000), { q: 2 });
      break;
    }
    case 'strain': {
      // A long low groan running off through the sheet, then the crack itself, sharper the nearer it is to giving way.
      const out = a.at(ev.x + 0.5, ev.y + 0.5, 60);
      if (!out) break;
      e.tone(out, 'sine', rnd(260, 420), t, 0.35, 0.05 + 0.08 * ev.strain, { to: rnd(70, 110) });
      e.burst(out, t + rnd(0, 0.08), 0.05, 0.12 + 0.25 * ev.strain, 'highpass', rnd(1800, 3200), { q: 3 });
      break;
    }
    case 'thawed': {
      const out = crowded(a, 'thawed', t) ? null : a.at(ev.x + 0.5, ev.y + 0.5, 30);
      if (out) e.tone(out, 'sine', rnd(900, 1500), t, 0.08, 0.03, { to: rnd(500, 700) });
      break;
    }
    case 'shatter': {
      const out = a.at(ev.x, ev.y);
      if (!out) break;
      const ent = state.entities.get(ev.entity);
      strike(e, out, t, ent ? a.thing(ent) : 'glass', { strength: 1, ...(ent ? {} : { mass: 10 }), breaks: true });
      break;
    }
    case 'itemBroke': {
      const out = a.at(ev.x, ev.y, 70, ev.z);
      const it = itemDef(CONTENT, ev.item);
      if (out) strike(e, out, t, it ? { ...asItem(ev.item), worn: 1 } : 'glass', { strength: 1, mass: (it?.weight ?? 1) * 10, breaks: true });
      break;
    }
    case 'glide':
      {
        const who = state.entities.get(ev.entity);
        const out = ev.entity === localId ? e.sfx : who ? a.at(who.pos.x, who.pos.y, 60, who.z + 2) : null;
        if (!out) break;
        // The cloth cracks full of air; folded, it flaps down and the spars knock together.
        e.burst(out, t, jit(0.25, 0.15), ev.open ? 0.2 : 0.09, 'bandpass', jit(ev.open ? 700 : 1100, 0.12), { q: 1.2, to: jit(300, 0.15) });
        if (ev.open) e.burst(out, t + 0.07, 0.14, 0.2, 'lowpass', jit(240, 0.12), { attack: 0.006 });
        else strike(e, out, t + 0.16, 'wood', { strength: 0.2, mass: 3 });
        for (let i = 1; i < 4; i++) e.burst(out, t + i * jit(0.09, 0.2), 0.07, 0.09 / i, 'bandpass', jit(900, 0.2), { q: 1 });
      }
      break;
    case 'locked': {
      const out = a.at(ev.x, ev.y, 20);
      if (out) heldFast(e, out, t);
      break;
    }
    case 'unlocked': {
      const out = a.at(ev.x, ev.y, 20);
      if (!out) break;
      // Wards scraping past, then the bolt snapping back.
      e.burst(out, t, jit(0.12, 0.2), 0.08, 'bandpass', jit(2600, 0.1), { q: 3, to: jit(1800, 0.1) });
      strike(e, out, t + jit(0.14, 0.2), 'metal', { strength: 0.3, mass: 1.5, weapon: 'pierce' });
      strike(e, out, t + jit(0.17, 0.2), 'wood', { strength: 0.3, mass: 20 });
      break;
    }
    case 'equip': {
      if (!ev.sheathe) {
        // A thing taken in hand: cloth, then what it is made of settling in the grip.
        const who = state.entities.get(ev.entity);
        const near = ev.entity === localId ? e.sfx : who ? a.at(who.pos.x, who.pos.y, 12, who.z + 1, 0.5) : null;
        const it = ev.item ? itemDef(CONTENT, ev.item) : undefined;
        if (!near) break;
        rustle(e, near, t, 0.07, 0.16);
        if (it) strike(e, near, t + 0.1, asItem(ev.item), { strength: 0.05 });
        break;
      }
      // Sheathing: a long scrape along the scabbard, rising as it is drawn (a hard blade rings free), falling as it goes home (a soft clack).
      const ent = state.entities.get(ev.entity);
      const out = ev.entity === localId ? e.sfx : ent ? a.at(ent.pos.x, ent.pos.y, 15, ent.z) : null;
      if (!out) break;
      const drawn = ev.sheathe === 'out';
      const id = drawn ? ev.item : (ent?.actor?.sheathed ?? null);
      const hard = ((id ? itemDef(CONTENT, id)?.look?.plate : undefined) ?? 0) > 0.5;
      const len = jit(drawn ? 0.3 : 0.26, 0.1);
      e.burst(out, t, len, hard ? 0.16 : 0.1, 'bandpass', jit(drawn ? 2400 : 5200, 0.1), { q: hard ? 7 : 2, to: jit(drawn ? 6200 : 2200, 0.1), attack: 0.04 });
      if (drawn && hard) strike(e, out, t + len, asItem(id), { strength: 0.15, mass: 4 });
      else if (!drawn) strike(e, out, t + len, 'wood', { strength: 0.3, mass: 4 });
      break;
    }
    case 'armour': {
      // Buckles and plate: a hard piece clinks, cloth and hide rustle; a piece that breaks clatters.
      const ent = state.entities.get(ev.entity);
      const out = ent ? a.at(ent.pos.x, ent.pos.y, 20, ent.z) : null;
      if (!out) break;
      const hard = ((ev.item ? itemDef(CONTENT, ev.item)?.look?.plate : undefined) ?? (ev.broke ? 1 : 0)) > 0.5;
      if (ev.broke) strike(e, out, t, 'metal', { strength: 0.5, mass: 2 });
      else strike(e, out, t, hard ? 'metal' : 'soft', { strength: ev.entity === localId ? 0.3 : 0.15, mass: hard ? 1 : 0.3 });
      break;
    }
    default:
      return false;
  }
  return true;
}
