// Plain-language lines describing a spell for the runebook: how it is let go, what it does, what the augments changed
import type { Content, Effect, SpellDef } from '../types';

const sec = (ticks: number): string => `${(ticks / 20).toFixed(ticks % 20 ? 1 : 0)} s`;

/** Plain-language lines describing what a spell does, for the runebook. */
export function describeSpell(c: Content, s: SpellDef): string[] {
  const d = s.delivery;
  const lines: string[] = [];
  const reach = s.area > 1 ? ` and friends within ${(2.5 * (s.area - 1)).toFixed(1)} m` : '';
  const who = s.seek > 0 ? 'the nearest friend (else you)' : 'you';
  switch (d.type) {
    case 'bolt':
      lines.push(d.gravity > 5 ? 'Lobbed in an arc.' : d.speed > 22 ? 'Flies fast and straight.' : 'Flies as a bolt.');
      break;
    case 'beam':
      lines.push(`Strikes at once along a line up to ${d.range.toFixed(0)} m.`);
      break;
    case 'cone':
      lines.push(`Sweeps a cone ${d.range.toFixed(0)} m ahead.`);
      break;
    case 'nova':
      lines.push(s.seek > 0 ? `Bursts ${d.radius.toFixed(0)} m around the nearest foe (else you).` : `Bursts out ${d.radius.toFixed(0)} m around you.`);
      break;
    case 'body':
      lines.push(`Soaks into ${who}${reach}, working every ${sec(d.every)} for ${sec(d.ticks)}.`);
      break;
    case 'brand':
      lines.push(`Soaks into what ${who === 'you' ? 'you hold' : `${who} holds`}${reach}: the next ${d.charges} blows within ${sec(d.ticks)} carry it.`);
      break;
    case 'glyph':
      lines.push(`Thrown down, it waits ${sec(d.life)} and bursts when something comes within ${d.trigger.toFixed(1)} m.`);
      break;
    case 'sprite':
      lines.push(`Calls a wisp that follows you for ${sec(d.life)}, shooting bolts at whatever fights you every ${sec(d.every)}.`);
      break;
  }
  if (s.copies > 1) {
    const how = d.type === 'nova' ? 'rings, each wider' : d.type === 'body' || d.type === 'brand' ? 'friends at once' : 'at once, fanned out';
    lines.push(`${s.copies} ${how}.`);
  }
  if (s.seek > 0 && (d.type === 'bolt' || d.type === 'glyph' || d.type === 'sprite')) lines.push(d.type === 'glyph' ? 'Creeps towards foes nearby.' : 'Steers towards foes.');
  else if (s.seek > 0 && (d.type === 'beam' || d.type === 'cone')) lines.push('Turns towards the nearest foe in front.');
  const what = d.type === 'body' ? 'Each pulse' : d.type === 'brand' ? 'Each blow' : d.type === 'cone' || d.type === 'nova' ? 'On each body' : 'On a hit';
  const hit = effectWords(c, s.hit, s.power);
  if (hit) lines.push(`${what}: ${hit}.`);
  const burst = effectWords(c, s.burst.effects, s.power);
  if (burst && s.burst.radius > 0) lines.push(`${d.type === 'cone' || d.type === 'nova' ? 'On the ground' : `Where it bursts (${s.burst.radius.toFixed(1)} m)`}: ${burst}.`);
  if (s.zone > 0) lines.push(`The burst lingers ${sec(s.zone)}.`);
  if (s.friendly && d.type !== 'body') lines.push('Spares your friends.');
  return lines;
}

export function effectWords(c: Content, list: readonly Effect[], power: number): string {
  const parts: string[] = [];
  for (const e of list) {
    switch (e.type) {
      case 'damage':
        parts.push(e.kind === 'sonic' ? 'rings ice, glass and clay apart' : `${Math.round(e.amount * power)} ${e.kind} damage`);
        break;
      case 'heal':
        parts.push(`heals ${Math.round(e.amount * power)}`);
        break;
      case 'knit':
        parts.push('eases hurt limbs');
        break;
      case 'restore':
        parts.push(`restores ${e.stat}`);
        break;
      case 'status':
        parts.push(`${(c.statuses[e.id]?.name ?? e.id).toLowerCase()} for ${Math.round((e.ticks * power) / 20)}s`);
        break;
      case 'cure':
        parts.push(({ fire: 'puts out flames', cold: 'drives off the chill', water: 'dries you', poison: 'cures poison', stun: 'steadies' } as Record<string, string>)[e.tag] ?? `removes ${e.tag}`);
        break;
      case 'push':
        parts.push(e.force > 0 ? 'shoves' : 'lifts you up');
        break;
      case 'voice':
        parts.push(`calls out in your voice, heard ${Math.round(c.rules.senses.loud.voiceThrown! * e.carry * power)} m off`);
        break;
      case 'heat':
        parts.push('sets alight');
        break;
      case 'soak':
        parts.push('soaks');
        break;
      case 'chill':
        parts.push('chills, freezes water');
        break;
      case 'coat':
        parts.push(`spills ${e.liquid}`);
        break;
      case 'spawn':
        parts.push(`calls ${c.things[e.thing]?.name ?? e.thing}`);
        break;
    }
  }
  return [...new Set(parts)].join(', ');
}

