// Talk with a crew below ground: who they are and how it goes with them, the way to their stair, and offering to lead them out when they have lost it
import type { DialogueOption, Entity, Group, SimContext } from '../../types';
import { direction, fillText } from '../../content';
import { groupOf } from './passage';
import { distanceWords } from './topics';

const lost = (ctx: SimContext, g: Group): boolean => g.journey === ctx.content.groups[g.kind]?.marks?.strays;

/** Their crew, if they are of one that goes by marks. */
function crewOf(ctx: SimContext, npc: Entity): Group | undefined {
  const g = groupOf(ctx, npc);
  return g && ctx.content.groups[g.kind]?.marks ? g : undefined;
}

export function trailGreeting(ctx: SimContext, npc: Entity): string | undefined {
  const g = crewOf(ctx, npc);
  const T = ctx.content.talk.trail;
  if (!g) return undefined;
  return fillText(lost(ctx, g) ? T.greetLost : ctx.content.journeys[g.journey]?.to === 'home' ? T.greetHome : T.greet, { name: g.name });
}

export function trailOptions(ctx: SimContext, npc: Entity): DialogueOption[] {
  const g = crewOf(ctx, npc);
  const T = ctx.content.talk.trail;
  if (!g) return [];
  return [{ label: T.ask, action: 'wayUp' }, ...(lost(ctx, g) && g.led === undefined ? [{ label: T.lead, action: 'leadOut' } as const] : [])];
}

/** The way to their stair, as far as they know it; or they get to their feet and come along. */
export function trailChoice(ctx: SimContext, npc: Entity, pl: Entity, action: 'wayUp' | 'leadOut'): string {
  const g = crewOf(ctx, npc);
  const T = ctx.content.talk.trail;
  if (!g) return '';
  if (action === 'leadOut') {
    if (lost(ctx, g)) g.led = pl.id;
    return T.leading;
  }
  if (lost(ctx, g)) return T.wayLost;
  return fillText(T.way, { dir: direction(npc.pos, g.home), dist: distanceWords(ctx, Math.hypot(g.home.x - npc.pos.x, g.home.y - npc.pos.y)) });
}
