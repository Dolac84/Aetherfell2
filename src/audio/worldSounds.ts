// Sounds of things in the world: statuses, doors, throws, impacts, fire, water, jumps, pickups, chests, speech, thunder (split from gameAudio.ts)
import type { SimEvent, SimState } from '../types';
import { CONTENT, itemDef, thingDef, spellFor } from '../content';
import { brush, rustle, chew, creak, crowded, fatigue, gulp, gush, jit, murmur, quiver, rint, rnd, runeStrike, stable, statusOn, step, strike, swing } from './sfx';

import { clink } from './poseSounds';
import { asGround, asItem, treadOn } from './struck';
import { gaitOf } from './gait';
import { door } from './doorSounds';
import { ringBell } from './heartSounds';
import { coins, lay, pen } from './handSounds';
import type { GameAudio } from './gameAudio';
import type { AudioEngine } from './engine';

/** Plays this event's sound if it is one of these; false when it is not. */
export function worldSounds(a: GameAudio, ev: SimEvent, state: SimState, localId: number | null): boolean {
  const e = a.e;
  if (!e) return false;
  const t = e.now;
  switch (ev.type) {
    case 'statusOn': {
      const def = CONTENT.statuses[ev.status];
      // Hunger, cold and weariness are the body's own noises (selfSounds.ts), not magic.
      if (!def || def.tags.includes('need')) break;
      if (def.tags.includes('wound')) {
        const hurt = state.entities.get(ev.entity);
        const at = ev.entity === localId ? e.sfx : hurt ? a.at(hurt.pos.x, hurt.pos.y, 20, hurt.z + 0.8) : null;
        if (at) strike(e, at, t, 'flesh', { strength: 0.35, mass: 6, weapon: 'cut' });
        a.say(hurt, 'gasp', 1.4, 20);
        break;
      }
      if (ev.entity === localId) statusOn(e, e.sfx, t, CONTENT, def, 1);
      else {
        const ent = state.entities.get(ev.entity);
        const out = ent ? a.at(ent.pos.x, ent.pos.y, 20, ent.z) : null;
        if (out) statusOn(e, out, t, CONTENT, def, 0.5);
      }
      break;
    }
    case 'ward': {
      // Onto ground that is closed to you: a watchman's spear butt, twice, on the stones ahead.
      if (ev.player !== localId || !ev.barred) break;
      for (const at of [0, 0.34]) {
        strike(e, e.sfx, t + at, 'wood', { strength: 0.45, mass: 3, weapon: 'blunt' });
        strike(e, e.sfx, t + at + 0.004, 'stone', { strength: 0.3, mass: 3, weapon: 'blunt' });
      }
      break;
    }
    case 'stoked': {
      // A log knocked down on the others, then the flames taking hold of it.
      const out = a.at(ev.x, ev.y, 22, ev.z);
      if (!out) break;
      strike(e, out, t, 'wood', { strength: 0.5, mass: 5 });
      for (let i = 0; i < 9; i++) e.burst(out, t + 0.15 + rnd(0, 1.3), 0.015, rnd(0.05, 0.13), 'bandpass', rnd(1200, 4200), { q: 2.5 });
      e.burst(out, t + 0.2, 1.1, 0.1, 'lowpass', jit(420, 0.2), { attack: 0.35 });
      break;
    }
    case 'fireOut': {
      const out = a.at(ev.x, ev.y, 14, ev.z);
      if (out) e.burst(out, t, 0.9, 0.07, 'highpass', jit(2600, 0.2), { to: 900, attack: 0.05 });
      break;
    }
    case 'fizzle':
      if (ev.entity === localId) {
        // The spell sputters out: a few spits, then a dull puff.
        for (let i = 3 + Math.floor(Math.random() * 3); i > 0; i--) e.burst(e.sfx, t + rnd(0, 0.18), 0.02, 0.1, 'bandpass', rnd(1500, 3500), { q: 2 });
        e.burst(e.sfx, t + 0.05, 0.25, 0.13, 'lowpass', jit(500, 0.2), { to: 150, attack: 0.02 });
      }
      break;
    case 'spellPrepared':
      // The runes rush home into the book one on another's heels, each still what it is.
      if (ev.entity === localId) (spellFor(CONTENT, ev.spell)?.runes ?? []).slice(0, 8).forEach((id, i) => runeStrike(e, e.sfx, t + i * jit(0.055, 0.2), CONTENT, id, 0.3, 0.16));
      break;
    case 'runeLearned':
      // The music engine plays an in-key shimmer for a.
      break;
    case 'doorToggled':
      door(a, e, t, ev);
      break;
    case 'doorJammed': {
      const out = a.at(ev.x + 0.5, ev.y + 0.5);
      if (out) strike(e, out, t, a.wall(ev.x + 0.5, ev.y + 0.5), { strength: 0.8, mass: 60, weapon: 'blunt' });
      break;
    }
    case 'thrown': {
      const out = a.at(ev.x, ev.y, 30);
      const ent = state.entities.get(ev.entity);
      const mass = ent ? thingDef(CONTENT, ent.def).body.mass : 5;
      // Heavier things leave the hands with a deeper, slower whoosh.
      if (out) swing(e, out, t, { reach: 2, speed: Math.min(1.5, Math.max(0.5, Math.pow(10 / Math.max(0.5, mass), 0.25))), level: 0.17 });
      break;
    }
    case 'lodge': {
      const out = a.at(ev.x, ev.y, 30);
      if (!out) break;
      const cls = ev.soft ? 'flesh' : a.wall(ev.x, ev.y);
      strike(e, out, t, cls, { strength: Math.min(1, ev.speed / 45), mass: 0.4, weapon: 'pierce' });
      if (!ev.soft) quiver(e, out, t, 0.03);
      break;
    }
    case 'impact': {
      const out = a.at(ev.x, ev.y);
      if (!out) break;
      const ent = state.entities.get(ev.entity);
      const n = a.recent.hit(`impact:${ev.entity}`, t, 0.5);
      strike(e, out, t, a.thing(ent), { strength: ev.strength * fatigue(n) });
      break;
    }
    case 'propBroken': {
      const out = a.at(ev.x, ev.y);
      if (!out) break;
      const def = thingDef(CONTENT, ev.def);
      strike(e, out, t, { cls: CONTENT.materials[def.material]?.sound ?? 'wood', names: [def.material, ev.def], mass: def.body.mass }, { strength: 1, breaks: true });
      break;
    }
    case 'drip': {
      // Heard where it lands, when it lands: a plink with a bubble in it on water, a tick on hard ground, hardly a pat on soft.
      const out = a.at(ev.x, ev.y, 26, ev.to + 0.1, 0.4);
      if (!out || !a.tiles) break;
      const at = t + Math.sqrt((2 * Math.max(0, ev.z - ev.to)) / 9.8);
      const under = treadOn(state, a.tiles, ev.x, ev.y, ev.to);
      const cls = under ? CONTENT.materials[under.material]?.sound : 'soft';
      const pool = cls === 'water' || a.tiles.wet(ev.x, ev.y) > 0.5;
      const big = rnd(0.7, 1.3);
      e.burst(out, at, 0.012, 0.05 * big, 'bandpass', rnd(2200, 4200), { q: 2, attack: 0.001 });
      if (pool) e.tone(out, 'sine', rnd(700, 1300) / big, at + 0.012, rnd(0.05, 0.09), 0.05 * big, { to: rnd(1700, 2700), attack: 0.002 });
      else strike(e, out, at, asGround(under, a.matter, ev.x, ev.y, ev.to), { strength: 0.05, mass: 0.05 });
      if (pool && Math.random() < 0.4) e.tone(out, 'sine', rnd(1300, 2100), at + rnd(0.09, 0.16), 0.03, 0.018, { to: rnd(2200, 3000), attack: 0.002 });
      break;
    }
    case 'burntOut': {
      // Embers settling: a last few pops and a soft collapse of ash.
      const out = crowded(a, 'burntOut', t) ? null : a.at(ev.x + 0.5, ev.y + 0.5, 25);
      if (!out) break;
      for (let i = rint(1, 3); i > 0; i--) e.burst(out, t + (i - 1) * rnd(0.08, 0.2), 0.015, 0.05, 'highpass', rnd(2000, 4500), { q: 1 });
      e.burst(out, t + rnd(0.02, 0.08), jit(0.4, 0.2), 0.04, 'lowpass', jit(400, 0.2), { to: 150, attack: 0.05 });
      break;
    }
    case 'ignited': {
      const out = a.fireShot(t) ? a.at(ev.x + 0.5, ev.y + 0.5, 40) : null;
      if (out && Math.random() < 0.3) e.burst(out, t, jit(0.6, 0.25), jit(0.12, 0.2), 'lowpass', jit(300, 0.2), { to: jit(1200, 0.2), attack: 0.05 });
      break;
    }
    case 'doused': {
      const out = a.fireShot(t) ? a.at(ev.x + 0.5, ev.y + 0.5, 30) : null;
      if (out && Math.random() < 0.4) e.burst(out, t, jit(0.8, 0.25), jit(0.1, 0.2), 'highpass', jit(3000, 0.15), { to: jit(1800, 0.15), attack: 0.02 });
      break;
    }
    case 'rinsed': {
      // Hands rubbed over each other in the wet, and a last shake once clean.
      const out = a.at(ev.x, ev.y, 18, ev.z + 0.8);
      if (!out) break;
      for (let i = 0; i < (ev.clean ? 3 : 2); i++) e.burst(out, t + i * jit(0.13, 0.25), jit(0.1, 0.3), jit(ev.clean ? 0.07 : 0.05, 0.25), 'bandpass', jit(ev.clean ? 1900 : 1200, 0.2), { q: 1.1, to: jit(520, 0.25), attack: 0.02 });
      e.tone(out, 'sine', rnd(500, 900), t + rnd(0.05, 0.2), 0.06, 0.02, { to: rnd(1100, 1700) });
      break;
    }
    case 'splash': {
      // A wake (nothing going down into the water) is heard in the wader's own footsteps.
      const out = ev.vz > -1 ? null : a.at(ev.x, ev.y, 40, ev.z);
      if (!out) break;
      const size = ev.force;
      const small = Math.min(1, size / 0.12);
      e.burst(out, t, jit(0.12 + small * 0.18 + size * 0.4, 0.15), 0.14 * small + size * 0.15, 'bandpass', jit(900, 0.12) / (0.8 + size * 0.4), { q: 0.8, to: jit(250, 0.15) });
      for (let i = 2 + Math.floor(Math.random() * (3 + size * 4)); i > 0; i--) e.tone(out, 'sine', rnd(600, 1400), t + rnd(0.05, 0.3 + size * 0.2), 0.06, 0.03 * small, { to: rnd(1600, 2400) });
      break;
    }
    case 'consumed': {
      const out = ev.entity === localId ? e.sfx : a.at(ev.x, ev.y, 20, ev.z);
      const it = itemDef(CONTENT, ev.item);
      if (!out || !it) break;
      const v = ev.entity === localId ? 1 : 0.6;
      if (it.category === 'food') {
        // Bites and chewing: dry crunches, then softer ones.
        // A traveller has chewed all along (beatSounds.ts) and only swallows now; anyone else eats it from here.
        const n = state.entities.get(ev.entity)?.player ? 0 : 3 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) chew(e, out, t + i * jit(0.34, 0.2), (i === 0 ? 0.16 : 0.11) * v);
        gulp(e, out, t + n * 0.34 + 0.05, 0.08 * v);
        break;
      }
      // Gulps: a low wet glug each, rising as the flask empties, then a little glassy shimmer if it is a potion.
      for (let i = 0, n = 2 + Math.floor(Math.random() * 2); i < n; i++) {
        gulp(e, out, t + i * jit(0.3, 0.15), 0.1 * v, 1 - i / n);
      }
      if (it.category === 'potion') strike(e, out, t + jit(0.8, 0.15), 'glass', { strength: 0.2 * v, mass: 0.4 });
      break;
    }
    case 'jump':
      {
        // Pushed off the ground by its own weight, with a flap of whatever is worn.
        const who = state.entities.get(ev.entity);
        const out = ev.entity === localId ? e.sfx : who ? a.at(who.pos.x, who.pos.y, 14, who.z, 0.5) : null;
        const big = Math.min(2, Math.sqrt((who ? thingDef(CONTENT, who.def).body.mass : 70) / 70));
        if (!out) break;
        e.burst(out, t, jit(0.1, 0.2), 0.11 * big, 'lowpass', jit(400, 0.15) / big);
        e.burst(out, t + 0.03, 0.14, 0.04, 'bandpass', jit(1300, 0.2), { q: 0.8, to: 700, attack: 0.03 });
      }
      break;
    case 'land': {
      // Landing sounds like the ground landed on, harder the faster and heavier the fall.
      const who = state.entities.get(ev.entity);
      const mine = ev.entity === localId;
      const out = mine ? e.sfx : who?.actor && ev.speed > 3 ? a.at(who.pos.x, who.pos.y, 30, who.z, 0.7) : null;
      if (!who || !out) break;
      const under = a.tiles ? treadOn(state, a.tiles, who.pos.x, who.pos.y, who.z) : undefined;
      const mass = thingDef(CONTENT, who.def).body.mass;
      e.burst(out, t, jit(0.15, 0.15), Math.min(0.3, ev.speed * 0.018) * Math.min(1.5, Math.sqrt(mass / 70)), 'lowpass', jit(260, 0.12));
      step(e, out, t, asGround(under, a.matter, who.pos.x, who.pos.y, who.z), { level: Math.min(0.18, ev.speed * 0.012), mass, wet: a.tiles?.wet(who.pos.x, who.pos.y) ?? 0, foot: 0, ...gaitOf(who) });
      clink(e, out, t, who, 1.7);
      break;
    }
    case 'journal':
      // Small news is only written down; a turn in the story is the score's to tell (music/reactions.ts).
      if (!ev.moment) pen(e, e.sfx, t);
      break;
    case 'rung': {
      const bell = state.entities.get(ev.bell);
      const def = bell ? thingDef(CONTENT, bell.def) : undefined;
      if (!def?.rings) break;
      const { note, far } = def.rings;
      const d = a.where(ev.x, ev.y, ev.z).d;
      const out = a.at(ev.x, ev.y, far, ev.z, 2);
      if (!out) break;
      // The clapper, then the bell itself; far off it comes late.
      const at = t + Math.min(2.5, d / 340);
      strike(e, out, at, 'metal', { strength: 0.5, mass: 8, weapon: 'blunt' });
      ringBell(e, out, note * jit(1, 0.002), at, 0.12 * Math.min(6, 1 + d / 40), Math.min(1, 160 / note) * 0.6 + 0.1);
      break;
    }
    case 'scene': {
      // The moment catches: a low thump like your own heart, and the noise of the fight sucked away under it.
      if (ev.player !== localId) break;
      e.tone(e.sfx, 'sine', jit(74, 0.06), t, 0.5, 0.3, { to: 38, attack: 0.004 });
      e.burst(e.sfx, t, 0.06, 0.1, 'lowpass', jit(700, 0.2), { to: 200, attack: 0.002 });
      e.burst(e.sfx, t + 0.04, jit(0.9, 0.15), 0.09, 'bandpass', jit(900, 0.15), { q: 0.7, to: 160, attack: 0.03 });
      break;
    }
    case 'laid': {
      // Stems and petals set down in the grass.
      const out = a.at(ev.x, ev.y, 14, ev.z);
      if (out) for (const [at, loud] of [[0, 0.09], [0.16, 0.05]] as const) rustle(e, out, t + at, loud, 0.18);
      break;
    }
    case 'rustled': {
      // Somebody trying to keep still in the grass, and not quite managing.
      const out = a.at(ev.x, ev.y, 16, ev.z);
      if (out) brush(e, out, t, 0.05, 0.6);
      break;
    }
    case 'sprung': {
      // Stems torn aside all at once, cloth and boots after them.
      const out = a.at(ev.x, ev.y, 45, ev.z);
      if (!out) break;
      for (const [at, loud] of ev.seen ? ([[0, 0.12]] as const) : ([[0, 0.3], [0.09, 0.22], [0.2, 0.12]] as const)) brush(e, out, t + at, loud, 0.5);
      rustle(e, out, t + 0.05, ev.seen ? 0.06 : 0.16, 0.35);
      break;
    }
    case 'filched': {
      // Cloth brushed aside and a chink of silver: close at your own hip, or somebody else's across the street.
      const out = ev.player === localId ? e.sfx : a.at(ev.x, ev.y, 9, ev.z);
      if (!out) break;
      rustle(e, out, t, 0.05, 0.2);
      coins(e, out, t + 0.16, 2);
      break;
    }
    case 'dealt': {
      const mine = ev.a === localId || ev.b === localId;
      const out = mine ? e.sfx : a.at(ev.x, ev.y, 14, ev.z);
      if (out && ev.coin) coins(e, out, t, 5);
      break;
    }
    case 'beaten': {
      // What they threw down hits the ground and rattles still.
      const it = ev.threw ? itemDef(CONTENT, ev.threw) : null;
      const out = it ? a.at(ev.x, ev.y, 40) : null;
      if (!it || !out) break;
      for (let i = 0, tt = t + 0.25; i < 4; i++) {
        strike(e, out, tt, asItem(ev.threw), { strength: 0.6 * 0.55 ** i });
        tt += jit(0.17 * 0.7 ** i, 0.2);
      }
      break;
    }
    case 'rip': {
      const out = a.recent.hit(`rip:${ev.craft}`, t, 1.2) > 1 ? null : a.at(ev.x, ev.y, 90, ev.z);
      if (!out) break;
      // Cloth parting thread by thread, then the gas getting away.
      for (let i = 0; i < 16; i++) e.burst(out, t + i * jit(0.045, 0.3), 0.05, jit(0.09, 0.3), 'bandpass', 1500 + i * 110, { q: 1.4, attack: 0.002 });
      e.burst(out, t, 0.9, 0.1, 'highpass', 1300, { q: 0.7, to: 3200, attack: 0.05 });
      e.burst(out, t + 0.6, 3.5, 0.07, 'highpass', 3000, { q: 0.6, to: 1800, attack: 0.5, hold: 0.2 });
      break;
    }
    case 'tied': {
      const out = a.at(ev.x, ev.y, 20, ev.z + 1);
      if (!out) break;
      // Rope run through itself and hauled tight in two pulls; or its turns coming off and the end dropping.
      e.burst(out, t, 0.35, 0.07, 'bandpass', ev.loose ? 1500 : 900, { q: 1.2, to: ev.loose ? 700 : 1700, attack: 0.06 });
      if (ev.loose) strike(e, out, t + 0.4, 'soft', { strength: 0.35, mass: 2 });
      else for (const d of [0.4, 0.68]) creak(e, out, t + d, 0.2, 0.05, jit(95, 0.1), 1.5);
      break;
    }
    case 'drum': {
      const out = a.at(ev.x, ev.y, 380, ev.z, 0.6);
      if (!out) break;
      // A slack hide struck low: a heavy stroke and the lighter one that lifts the oars.
      for (const [d, k] of [[0, 1], [0.42, 0.55]] as const) {
        e.tone(out, 'sine', jit(92, 0.03), t + d, 0.5, 0.34 * k, { to: 48 });
        e.burst(out, t + d, 0.07, 0.16 * k, 'lowpass', 520, { q: 0.8 });
      }
      break;
    }
    case 'castOff': {
      const out = a.at(ev.x, ev.y, 45, ev.z);
      if (!out) break;
      // The rope runs off its post and slaps down; the planks take the strain.
      e.burst(out, t, 0.45, 0.08, 'bandpass', 700, { q: 1.2, to: 1300, attack: 0.05 });
      strike(e, out, t + 0.45, 'soft', { strength: 0.5, mass: 6 });
      creak(e, out, t + 0.6, 0.6, 0.04, 60, 0.7);
      break;
    }
    case 'pickup':
      if (ev.player === localId) {
        const item = itemDef(CONTENT, ev.item);
        if (item?.category === 'currency') {
          coins(e, e.sfx, t, ev.count);
        } else {
          // The thing knocks against what it is made of as the hand closes, then the rustle of it going into the pack once it is there (content/handDeeds.ts `take`).
          strike(e, e.sfx, t, asItem(ev.item), { strength: 0.2 });
          e.burst(e.sfx, t + jit(0.4, 0.1), jit(0.25, 0.2), 0.05, 'bandpass', jit(1800, 0.2), { q: 0.8, attack: 0.04 });
        }
      } else {
        const who = state.entities.get(ev.player);
        const out = who ? a.at(who.pos.x, who.pos.y, 12, who.z + 0.6, 0.4) : null;
        if (out) lay(e, out, t, ev.item);
      }
      break;
    case 'poured': {
      const out = a.at(ev.x, ev.y, 35, ev.z);
      if (out) gush(e, out, t, 0.2);
      break;
    }
    case 'took':
    case 'returned': {
      // Goods lifted out of a store or laid back in it, by whoever else's hands (your own are heard as they go in the bag).
      const out = ev.entity === localId && ev.type === 'took' ? null : a.at(ev.x, ev.y, 14, ev.z + 0.5, 0.5);
      if (out) lay(e, out, t + (ev.type === 'took' ? 0 : 0.1), ev.item, 1.3);
      break;
    }
    case 'containerOpened': {
      const out = a.at(ev.x, ev.y);
      if (!out) break;
      const box = state.entities.get(ev.entity);
      // The latch, the lid's hinge creaking up, then the lid falling back against its stop.
      strike(e, out, t, 'metal', { strength: 0.2, mass: 2, weapon: 'pierce' });
      const dur = jit(0.45, 0.2);
      creak(e, out, t + 0.05, dur, 0.03, jit(45 * (1 + 0.35 * stable(ev.entity, 1)), 0.08), rnd(1.3, 1.8), 1100 * (1 + 0.35 * stable(ev.entity, 2)));
      strike(e, out, t + 0.05 + dur, a.thing(box), { strength: 0.3 });
      break;
    }
    case 'discovered':
    case 'skillUp':
      // Fanfares come from the music engine, in the key of whatever is playing.
      break;
    case 'say': {
      const sp = state.entities.get(ev.speaker);
      if (!sp) break;
      const out = a.at(sp.pos.x, sp.pos.y, 25, sp.z, 1.5, sp);
      const pv = a.personOf(sp);
      const v = pv ? null : a.voiceOf(sp);
      if (out && pv) a.spoken.set(sp.id, { start: performance.now() + (t - e.now) * 1000, marks: a.speakLine(`${sp.id}`, out, t, pv, ev.text) });
      else if (out && v) murmur(e, out, t, v, ev.text, 1);
      break;
    }
    case 'voiceThrown': {
      const pv = a.personOf(state.entities.get(ev.source));
      const out = a.at(ev.x, ev.y, CONTENT.rules.senses.loud.voiceThrown, ev.z, 1.5);
      if (out && pv) a.speakLine(`${ev.source}:thrown`, out, t, pv, ev.text);
      break;
    }
    case 'thunder': {
      // Thunder belongs to the sky: nobody hears it deep below.
      if (CONTENT.realms[state.realm]?.sky === false) break;
      const w = a.where(ev.x, ev.y);
      const delay = Math.min(3, w.d / 340);
      // A crack, then a roll that rumbles on for a while; far strikes lose their crack.
      const near = Math.max(0, 1 - w.d / 600);
      // Lightning strikes anywhere in sight: far storms only grumble.
      const far = Math.max(0.12, 1 - w.d / 12000);
      // The crack comes from where it struck; the roll echoes round the sky and leans only a little that way.
      const side = w.right / Math.max(1, Math.hypot(w.right, w.ahead));
      const crack = panned(e, side * THUNDER.crackPan, delay + 1);
      const roll = panned(e, side * THUNDER.rollPan, delay + 5);
      e.burst(roll, t + delay, jit(3.5, 0.3), 0.32 * far, 'lowpass', jit(160 * (0.6 + 0.4 * far), 0.2), { attack: 0.05, to: 60 });
      if (near > 0) e.burst(crack, t + delay, jit(0.4, 0.3), 0.2 * near, 'lowpass', jit(900, 0.2), { to: 200 });
      for (let i = Math.floor(rnd(1, 4)); i > 0; i--) e.burst(roll, t + delay + rnd(0.4, 2.5), jit(1.2, 0.3), rnd(0.08, 0.18) * far, 'lowpass', rnd(90, 180), { attack: 0.2, to: 50 });
      break;
    }
    case 'fallingStar': {
      // Only a fireball is heard: a thin hiss as it burns, and long after a soft double boom from very high up.
      if (ev.bright < CONTENT.sky.nightSky.falling.fireball || CONTENT.realms[state.realm]?.sky === false) break;
      const out = panned(e, 0, 11);
      e.burst(out, t, jit(1.4, 0.2), 0.02, 'highpass', jit(3800, 0.2), { attack: 0.3, to: 6500 });
      const late = t + rnd(4, 7);
      for (const [at, loud] of [[0, 0.16], [0.22, 0.12]] as const) e.burst(out, late + at, jit(1.8, 0.2), loud, 'lowpass', jit(110, 0.2), { attack: 0.02, to: 45 });
      break;
    }
    default:
      return false;
  }
  return true;
}

/** How far thunder leans toward the side it struck on (-1..1 of the stereo field). */
const THUNDER = { crackPan: 0.75, rollPan: 0.3 };

/** An ambience output leaning left or right (pan -1..1) that lets go of itself after `life` seconds. */
function panned(e: AudioEngine, pan: number, life: number): AudioNode {
  const p = e.ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  p.connect(e.amb);
  setTimeout(() => p.disconnect(), life * 1000 + 500);
  return p;
}
