// Runs one debug cheat for one traveller: the verbs about yourself, your bag and the sky (the rest in cheatWorld.ts)
import { YEAR, seasonName, yearPhase } from '../../content';
import type { CheatDef, CheatValue, Entity, SimContext } from '../../types';
import { bagOf, addItem } from '../../types';
import { tuneHeld } from '../../content';
import { worldCheat } from './cheatWorld';

/**
 * Debug cheats. `applyCheat` runs a `cheat` Command (the list of cheats is data in
 * content/cheats.ts). Every value is checked here, because a guest's request arrives from the network.
 */
export function applyCheat(ctx: SimContext, e: Entity, def: CheatDef, value: CheatValue): void {
  const { state, content } = ctx;
  const p = e.player;
  const sh = e.actor?.sheet;
  if (!p || !sh) return;
  const tell = (text: string): void => ctx.emit({ type: 'notice', player: e.id, text: `Cheat: ${text}` });
  const v = cheatNumber(def, value);
  const a = def.action;
  switch (a.type) {
    case 'toggle': {
      const cheats = (p.cheats ??= {});
      const on = !cheats[a.flag];
      cheats[a.flag] = on;
      if ((a.flag === 'fly' || a.flag === 'noclip') && on) p.gliding = false;
      tell(`${def.name} ${on ? 'on' : 'off'}.`);
      break;
    }
    case 'worldToggle': {
      const w = (state.cheats ??= {});
      const on = !w[a.flag];
      w[a.flag] = on;
      tell(`${def.name} ${on ? 'on' : 'off'}.`);
      break;
    }
    case 'callGroup': {
      const def = typeof value === 'string' ? content.groups[value] : undefined;
      if (!def || typeof value !== 'string') return tell('no such group.');
      (state.cheats ??= {}).callGroup = { kind: value, by: e.id };
      tell(`${def.ship ? 'a ship of' : 'a band of'} ${value} is on its way past you.`);
      break;
    }
    case 'daySpeed':
      (state.cheats ??= {}).daySpeed = v;
      tell(v === 0 ? 'the sun stands still.' : `the day runs ${v}× as fast.`);
      break;
    case 'restore': {
      const who = a.everyone ? Object.values(state.players).map((id) => state.entities.get(id)) : [e];
      for (const o of who) {
        if (!o?.player) continue;
        o.hp = o.maxHp;
        if (o.actor) {
          o.actor.sheet.mana = o.actor.sheet.maxMana;
          o.actor.sheet.stamina = o.actor.sheet.maxStamina;
        }
        o.player.downed = 0;
        o.status = {};
        delete o.severed;
        delete o.limbHarm;
      }
      tell(a.everyone ? 'every traveller is up and whole.' : 'fully healed.');
      break;
    }
    case 'setStat': {
      if (a.stat === 'skills') for (const s of Object.values(sh.skills)) s.level = v;
      else if (a.stat === 'stats') sh.stats.might = sh.stats.grace = sh.stats.will = v;
      else if (a.stat === 'maxHp') e.maxHp = e.hp = v;
      else if (a.stat === 'maxMana') sh.maxMana = sh.mana = v;
      else if (a.stat === 'maxStamina') sh.maxStamina = sh.stamina = v;
      else (p.cheats ??= {}).speed = v;
      tell(`${def.name.toLowerCase()}: ${v}.`);
      break;
    }
    case 'hurtSelf':
      state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'damage', amount: v, kind: 'blunt' }], source: null, from: null });
      break;
    case 'addSkill':
      for (const s of Object.values(sh.skills)) s.level += a.levels;
      tell(`every skill raised by ${a.levels}.`);
      break;
    case 'giveItem': {
      const item = typeof value === 'string' ? content.items[value] : undefined;
      if (!item || typeof value !== 'string') return tell('no such item.');
      const count = def.arg.kind === 'item' ? def.arg.count : 1;
      addItem(bagOf(e), value, count);
      ctx.emit({ type: 'pickup', player: e.id, item: value, count });
      break;
    }
    case 'giveCurrency':
      addItem(bagOf(e), content.rules.currency, v);
      ctx.emit({ type: 'pickup', player: e.id, item: content.rules.currency, count: v });
      break;
    case 'giveEverything': {
      const ids = Object.keys(content.items);
      for (const id of ids) addItem(bagOf(e), id, 1);
      tell(`one of each of ${ids.length} things.`);
      break;
    }
    case 'emptyBag':
      bagOf(e).length = 0;
      tell('your bag is empty.');
      break;
    case 'learnRune': {
      if (typeof value !== 'string' || !content.runes[value]) return tell('no such rune.');
      if (sh.runes.includes(value)) return tell('you already know that rune.');
      sh.runes.push(value);
      ctx.emit({ type: 'runeLearned', player: e.id, rune: value });
      break;
    }
    case 'learnAllRunes': {
      let n = 0;
      for (const r of content.runeOrder) {
        if (sh.runes.includes(r)) continue;
        sh.runes.push(r);
        n++;
      }
      tell(n ? `learned ${n} rune${n === 1 ? '' : 's'}.` : 'you already know every rune.');
      break;
    }
    case 'tuneHeld': {
      if (typeof value !== 'number' || !Number.isFinite(value)) break;
      const name = tuneHeld(content, e, a.tune, v);
      tell(name ? `${name}: ${def.name.toLowerCase()} set to ${v}.` : 'nothing in hand to tune.');
      break;
    }
    case 'setTime': {
      const h = typeof value === 'number' && Number.isFinite(value) ? ((value % 24) + 24) % 24 : 12;
      state.weather.time = h / 24;
      tell(`it is now ${String(Math.floor(h)).padStart(2, '0')}:${h % 1 >= 0.5 ? '30' : '00'}.`);
      break;
    }
    case 'setSeason': {
      const w = state.weather;
      const ahead = (((Number(value) || 0) - yearPhase(w)) % 1 + 1) % 1;
      w.day += Math.max(1, Math.round(ahead * YEAR.days));
      tell(`it is now day ${w.day}, ${seasonName(w)}.`);
      break;
    }
    case 'setNightSky': {
      state.weather.aurora = value === 'aurora' ? 1 : 0;
      state.weather.shower = value === 'shower' ? content.sky.nightSky.falling.times : 1;
      tell(`tonight: ${String(value)}.`);
      break;
    }
    case 'setWeather': {
      const w = state.weather;
      const sky = value === 'storm' ? { wet: 1, wind: 9 } : value === 'rain' ? { wet: 0.8, wind: 4 } : value === 'clear' ? { wet: 0.1, wind: 2 } : value === 'natural' ? { wet: -1, wind: 4 } : null;
      if (!sky) return tell('no such weather.');
      // Debug: pins the air's wetness everywhere ('natural' lets the drifting air mass decide again).
      if (sky.wet < 0) delete w.hold;
      else w.hold = sky.wet;
      const ang = Math.atan2(w.wind.y, w.wind.x);
      w.wind = { x: Math.cos(ang) * sky.wind, y: Math.sin(ang) * sky.wind };
      w.windTarget = { ...w.wind };
      // Hold it for about four minutes before the weather changes its mind again.
      w.nextShift = Math.round(240 / ctx.dt);
      ctx.emit({ type: 'weatherShift', wind: sky.wind });
      tell(`${String(value)}.`);
      break;
    }
    default:
      worldCheat(ctx, e, def, value, tell);
  }
}

/** The number argument, kept inside the cheat's own slider (its lowest when missing or not a number). */
export function cheatNumber(def: CheatDef, value: CheatValue): number {
  const lim = def.arg.kind === 'number' ? def.arg : { min: 0, max: 1 };
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(lim.min, Math.min(lim.max, value)) : lim.min;
}
