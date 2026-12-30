// What someone's story lays on their looks: an old hurt wrapped where a traveller gave it, the sash of the guild they belong to
import type { DressDef, Entity } from '../../types';
import { CONTENT, guildRank } from '../../content';

export interface Story {
  features: readonly string[];
  colors: Readonly<Record<string, readonly string[]>>;
  /** Tells one story from another (a change repaints the body). */
  key: string;
}

const PLAIN: Story = { features: [], colors: {}, key: '' };
const made = new Map<string, Story>();
/** The body parts a wrapping is drawn on (content/bodyPlans.ts). */
const WRAPS: Readonly<Record<string, string>> = { head: 'wrapHead', torso: 'wrapTorso', back: 'wrapTorso', arms: 'wrapArms', legs: 'wrapLegs' };

/** The guild whose sash they wear: a traveller's highest standing, or the guild of the work they do. */
function guildOf(e: Entity): string | undefined {
  if (e.npc) {
    const role = e.npc.role;
    return Object.keys(CONTENT.guilds).find((id) => CONTENT.guilds[id]?.roles.includes(role));
  }
  let best: string | undefined;
  let top = -1;
  for (const [id, points] of Object.entries(e.player?.guilds ?? {})) {
    const g = CONTENT.guilds[id];
    const r = g ? guildRank(g, points) : -1;
    if (r > top) [best, top] = [id, r];
  }
  return best;
}

export function storyOf(e: Entity): Story {
  const guild = guildOf(e);
  let part: string | undefined;
  let harm: string | undefined;
  // A traveller's own scars, one to a part, coloured by the latest.
  const own = (e.player?.scars ?? []).filter((m) => WRAPS[m.part] && !e.severed?.[m.part]);
  const last = own[own.length - 1];
  if (last) [part, harm] = [own.map((m) => m.part).join(' '), last.harm];
  for (const s of e.scores ?? []) for (const m of s.marks) if (m.harm && m.part && WRAPS[m.part] && !e.severed?.[m.part]) [part, harm] = [m.part, m.harm];
  const scar = harm ? (CONTENT.scores.scars as Record<string, readonly string[] | undefined>)[harm] : undefined;
  if (!guild && !scar) return PLAIN;
  const key = `|${guild ?? ''}|${scar ? `${part}${harm}` : ''}`;
  let st = made.get(key);
  if (!st) {
    st = {
      features: [...(guild ? ['sash'] : []), ...(scar ? (part ?? '').split(' ').map((q) => WRAPS[q] ?? '') : [])],
      colors: { ...(guild ? { sash: [CONTENT.guilds[guild]?.sash ?? ''] } : {}), ...(scar ? { wrap: scar } : {}) },
      key,
    };
    made.set(key, st);
  }
  return st;
}

export function storied(dress: DressDef | undefined, s: Story): DressDef | undefined {
  return s === PLAIN ? dress : { ...dress, features: [...(dress?.features ?? []), ...s.features], colors: { ...dress?.colors, ...s.colors } };
}
