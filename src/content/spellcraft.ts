// Composes any number of runes into a spell: elements (twisting in pairs), one form, augment dials; cost and channel time add up
import type { Content, Delivery, Effect, EssencePart, FormPart, RuneDef, RuneId, SpellDef, SpellId } from '../types';
import { composeLook } from './spellLook';

export type Composed = { ok: true; spell: SpellDef } | { ok: false; problem: string };

/** The id of the spell made from these runes, in the order they were set. */
export function spellKey(runes: readonly RuneId[]): SpellId {
  return runes.join('+');
}

const cache = new Map<string, Composed>();

/**
 * Combines runes into a spell. Pure and deterministic: the same runes always make the same spell,
 * so a spell id (the rune list) is all that saves, bolts and the network carry. There is no cap:
 * every rune adds aether and channel time, so a big spell is a slow, costly one.
 */
export function composeSpell(c: Content, runes: readonly RuneId[]): Composed {
  const key = spellKey(runes);
  const hit = cache.get(key);
  if (hit) return hit;
  if (cache.size > 4096) cache.clear();
  const out = compose(c, runes);
  cache.set(key, out);
  return out;
}

/** The spell for a spell id, or null if the id does not make a valid spell. */
export function spellFor(c: Content, id: SpellId): SpellDef | null {
  if (!id) return null;
  const r = composeSpell(c, id.split('+'));
  return r.ok ? r.spell : null;
}

type Element = { id: RuneId; def: RuneDef; part: EssencePart };

/** Pairs of elements laid together twist into another (Life and Earth into Rot), taking the first one's place. */
function twist(c: Content, list: Element[]): Element[] {
  const out = [...list];
  for (let i = 0; i < out.length; i++) {
    const a = out[i];
    for (const t of a?.part.twists ?? []) {
      const j = out.findIndex((e, k) => k !== i && e.id === t.with);
      const into = c.runes[t.into];
      if (j < 0 || !into?.essence) continue;
      out[i] = { id: t.into, def: into, part: into.essence };
      out.splice(j, 1);
      i = -1;
      break;
    }
  }
  return out;
}

/** Names laid more than once read "Fire×2". */
function counted(names: readonly string[]): string[] {
  const n = new Map<string, number>();
  for (const x of names) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].map(([x, k]) => (k > 1 ? `${x}×${k}` : x));
}

function lastingTicks(list: readonly Effect[], lasting: number): Effect[] {
  return lasting === 1 ? [...list] : list.map((e) => (e.type === 'status' ? { ...e, ticks: Math.round(e.ticks * lasting) } : e));
}

/** The form a spell with no form rune takes: the first form in the book. */
function bareForm(c: Content): FormPart | undefined {
  for (const id of c.runeOrder) {
    const f = c.runes[id]?.form;
    if (f) return f;
  }
  return undefined;
}

function compose(c: Content, runes: readonly RuneId[]): Composed {
  if (runes.length === 0) return { ok: false, problem: 'Choose at least one rune.' };
  const defs: RuneDef[] = [];
  for (const id of runes) {
    const d = c.runes[id];
    if (!d || d.hidden) return { ok: false, problem: `Unknown rune '${id}'.` };
    defs.push(d);
  }
  const forms = defs.filter((d) => d.form);
  if (forms.length > 1) return { ok: false, problem: 'Two forms pull the spell apart. Use one.' };
  const laid: Element[] = [];
  runes.forEach((id, i) => {
    const def = defs[i];
    if (def?.essence) laid.push({ id, def, part: def.essence });
  });
  if (!laid.length) return { ok: false, problem: 'A spell needs an element rune (Fire, Water, Air…).' };
  const form = forms[0]?.form ?? bareForm(c);
  if (!form) return { ok: false, problem: 'No form rune exists.' };
  const els = twist(c, laid);
  const augs = defs.flatMap((d) => (d.augment ? [d.augment] : []));

  let power = form.power;
  let cost = 1;
  let channel = 1;
  let area = 1;
  let speed = 1;
  let copies = 1;
  let seek = 0;
  let lasting = 1;
  for (const a of augs) {
    power *= a.power;
    cost *= a.cost;
    channel *= a.channel;
    area *= a.area;
    speed *= a.speed;
    copies += a.copies;
    seek += a.seek;
    lasting *= a.lasting;
  }
  const heft = els.reduce((s, e) => s + e.part.heft, 0) / els.length;
  const delivery = shapeDelivery(form.delivery, { area, speed, lasting, heft });
  const onBody = delivery.type === 'body';

  const hitList: Effect[] = [];
  const burstList: Effect[] = [];
  let burstRadius = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  for (const { part } of els) {
    hitList.push(...lastingTicks(onBody ? part.ward : part.hit, lasting));
    if (!onBody) burstList.push(...lastingTicks(part.burst.effects, lasting));
    burstRadius = Math.max(burstRadius, part.burst.radius);
    r += part.color.r;
    g += part.color.g;
    b += part.color.b;
  }
  const n = els.length;
  const first = els[0]?.part;
  if (!first) return { ok: false, problem: 'A spell needs an element rune.' };
  const id = spellKey(runes);
  const adjectives = counted(defs.flatMap((d) => (d.augment ? [d.augment.adjective] : [])));
  const noun = forms[0]?.form?.noun ?? form.noun;
  // A sprite shoots bolts of the same elements, carrying the augments marked `carried`.
  const shot = delivery.type === 'sprite' ? spellKey(runes.filter((_, i) => defs[i]?.essence || defs[i]?.augment?.carried)) : undefined;

  const spell: SpellDef = {
    id,
    name: [...adjectives, ...counted(els.map((e) => e.def.name)), noun].join(' '),
    words: defs.map((d) => d.word).join(' '),
    runes: [...runes],
    elements: els.map((e) => e.id),
    cost: Math.max(1, Math.round(defs.reduce((s, d) => s + d.cost, 0) * cost)),
    channel: Math.max(2, Math.round(defs.reduce((s, d) => s + d.channel, 0) * channel * 20)),
    power,
    delivery,
    copies,
    seek,
    area,
    // What soaks in or flies about on its own lasts longer instead.
    zone: lasting > 1 && (delivery.type === 'bolt' || delivery.type === 'beam' || delivery.type === 'cone' || delivery.type === 'nova' || delivery.type === 'glyph') ? Math.round(60 * (lasting - 1)) : 0,
    ...(shot ? { shot } : {}),
    hit: hitList,
    burst: { radius: onBody ? 0 : burstRadius * form.radius * area, effects: burstList },
    friendly: els.some((e) => e.part.friendly),
    light: { ...first.light, radius: first.light.radius * Math.min(2, Math.sqrt(power * copies)) },
    color: { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) },
    // An element laid again thickens the look as it thickens the spell.
    look: composeLook(els.map((e) => e.part), [form.look, ...augs.map((a) => a.look)], power * Math.sqrt(els.length / new Set(els.map((e) => e.id)).size), id),
  };
  return { ok: true, spell };
}

function shapeDelivery(d: Delivery, k: { area: number; speed: number; lasting: number; heft: number }): Delivery {
  switch (d.type) {
    case 'bolt':
      return { type: 'bolt', speed: d.speed * k.speed, gravity: Math.max(-2, d.gravity + k.heft), life: Math.round(d.life / Math.sqrt(k.speed)) };
    case 'beam':
      return { type: 'beam', range: d.range * Math.sqrt(k.speed) };
    case 'cone':
      return { type: 'cone', range: d.range * Math.sqrt(k.area), width: Math.max(0.2, d.width - (k.area - 1) * 0.15) };
    case 'nova':
      return { type: 'nova', radius: d.radius * k.area };
    case 'body':
      return { type: 'body', ticks: Math.round(d.ticks * k.lasting), every: d.every };
    case 'brand':
      return { type: 'brand', ticks: Math.round(d.ticks * k.lasting), charges: d.charges };
    case 'glyph':
      return { type: 'glyph', speed: d.speed * k.speed, gravity: Math.max(2, d.gravity + k.heft), life: Math.round(d.life * k.lasting), trigger: d.trigger * k.area };
    case 'sprite':
      return { type: 'sprite', life: Math.round(d.life * k.lasting), every: Math.max(6, Math.round(d.every / Math.sqrt(k.speed))), range: d.range, speed: d.speed * k.speed, roam: d.roam };
  }
}
