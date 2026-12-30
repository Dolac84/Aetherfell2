// The making window's word on how a piece should come out (the odds by quality and why), the pace and shard choices, and recipes not yet learned
import type { Entity, ItemStack, RecipeDef } from '../../types';
import { bagOf } from '../../types';
import { CONTENT, aName, craftAid, craftName, enchantPlan, haveFor, meanGrade, misfireChance, qualityWord, rankOdds, recipeAt, takeName, teachersOf, wouldTake } from '../../content';
import { esc } from './pieces';

const tenths = (share: number): string => `${Math.max(share > 0 ? 1 : 0, Math.round(share * 10))} in 10`;

/** "fine, about 6 in 10; plain 3 in 10", and the causes that lift or lower it. */
export function forecastHtml(e: Entity, r: RecipeDef, near: readonly Entity[], cart: readonly ItemStack[], want: Readonly<Record<string, string>>, share = 1): string {
  if (!r.grade) return '';
  // Judged as if the choices in the window were already made.
  const aid = craftAid(CONTENT, r, e, near, recipeAt(CONTENT, r, e), meanGrade(CONTENT, wouldTake(CONTENT, bagOf(e), r, cart, share)), want);
  const odds = rankOdds(CONTENT, aid.at)
    .map((o) => `${esc(qualityWord(CONTENT, o.quality))} ${tenths(o.share)}`)
    .join(', ');
  const cause = (n: number, up: string, down: string): string => (n > 0.05 ? `<span class="up">${up}</span>` : n < -0.05 ? `<span class="down">${down}</span>` : '');
  const why = [
    cause(aid.skill, 'your hand is past it', 'it is at the edge of your skill'),
    cause(aid.inputs, 'good stuff to work', 'poor stuff to work'),
    cause(aid.place, 'a well kept workshop', 'a battered workplace'),
    cause(aid.tool, 'a good tool', 'a poor or worn tool'),
    cause(aid.pace, 'taking your time', 'rushing it'),
  ].filter(Boolean);
  const paces = Object.entries(CONTENT.rules.crafting.paces);
  const pace = `<label class="dial"><small>pace</small><select data-d="pace"><option value="">Steady</option>${paces.map(([k, p]) => `<option value="${esc(k)}"${want.pace === k ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>`;
  return `<div>Should come out ${odds}.</div>${why.length ? `<div><small>${why.join(' · ')}</small></div>` : ''}${pace}`;
}

/** Binding a rune: how many shards, and how likely it slips at that strength. */
export function shardsHtml(e: Entity, r: RecipeDef, want: Readonly<Record<string, string>>): string {
  if (!r.enchant) return '';
  const plan = enchantPlan(CONTENT, e, want);
  if (typeof plan === 'string') return '';
  const opts = Array.from({ length: plan.most }, (_, i) => i + 1);
  const pick = `<label class="dial"><small>crystals to bind</small><select data-d="shards">${opts.map((n) => `<option value="${n}"${n === plan.shards ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`;
  const slip = misfireChance(CONTENT, r, e, plan.strength);
  return `${pick}<div>Strength ${plan.strength}: about ${tenths(slip)} it slips. A slip bursts it in your hands; one crystal goes with it and the rest stay whole.</div>`;
}

/** A recipe you are on the way to knowing: the parts you have handled or been told of, the rest kept dark, and how to learn it. */
export function halfHtml(e: Entity, id: string, r: RecipeDef, cart: readonly ItemStack[]): string {
  const sh = e.actor?.sheet;
  const touched = new Set(sh?.touched ?? []);
  const told = !!sh?.hinted?.includes(id);
  const needs = r.takes
    .map((t) => (told || touched.has(t.item ?? t.tag ?? '') ? `<div>· ${t.count} ${esc(takeName(CONTENT, t))} <small>(you have ${haveFor(CONTENT, e, t, cart)})</small></div>` : '<div class="short">· something you have not handled yet</div>'))
    .join('');
  const watched = sh?.watched?.[r.lore ?? id] ?? 0;
  const seen = watched > 0 ? `<div>You have watched it being made: ${Math.min(99, Math.floor((100 * watched) / (CONTENT.rules.crafting.watch * (r.level ?? 1))))}% of the way to knowing it.</div>` : '';
  const who = teachersOf(CONTENT, id).map(aName).join(' or ');
  const how = r.discover === false ? `No one guesses this from its parts. ${who ? `Take a lesson from ${who}, watch one of them make it, or find` : 'Find'} notes on it in old ruins.` : 'Handle every part to learn it, ask a crafter what goes into it, or watch one at work.';
  const name = r.lore ? craftName(CONTENT, id) : r.name;
  return `<div class="spellname">${esc(name.charAt(0).toUpperCase() + name.slice(1))} <small>(not learned)</small></div>${needs}${seen}<div class="problem">${how}</div>`;
}
