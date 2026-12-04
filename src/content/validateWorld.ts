// World checks: tiles, surfaces, biomes, roads, water and every picture a tile or thing names exist and make sense.
import { type Content, type DeckLook, Tile } from '../types';
import { SHAPE_LEDGER } from './shapeTable';
import { tileTableProblems } from './tiles';

/** A problem reporter: pushes `<where>: unknown <what>` unless `ok`. */
export type Need = (ok: boolean, where: string, what: string) => void;

/** Tiles, surfaces, biomes and world generation (the second half of validateContent). */
export function worldProblems(c: Content, out: string[], need: Need): void {
  out.push(...tileTableProblems());
  for (const [name, code] of Object.entries(Tile)) need(code in c.tiles, `types Tile.${name}`, `tile code ${code}`);
  const tileId = (id: string, where: string): void => need(id in c.tileIds, where, `tile '${id}'`);
  const tile = (k: number, where: string): void => need(k in c.tiles, where, `tile ${k}`);
  for (const [k, t] of Object.entries(c.tiles)) {
    need(t.floor in c.surfaces, `tile ${k} (${t.name})`, `surface '${t.floor}'`);
    if (t.shape !== 'floor' && t.shape !== 'billboard') need(t.wall in c.surfaces, `tile ${k} (${t.name})`, `wall surface '${t.wall}'`);
  }
  for (const [k, s] of Object.entries(c.matterStates)) {
    if (s.cover && 'surface' in s.cover) need(s.cover.surface in c.surfaces, `matter state ${k}`, `surface '${s.cover.surface}'`);
  }
  // A noise blob wider than 4 texels repeats once per tile, and the repeats line up into stripes across the ground.
  for (const [k, s] of Object.entries(c.surfaces)) for (const l of s.layers) {
    if ((l.kind === 'noise' || l.kind === 'patches') && (l.cells < 4 || 16 % l.cells !== 0)) out.push(`surface ${k}: ${l.kind} cells must be 4, 8 or 16, not ${l.cells}`);
  }
  let fallback = false;
  for (const [id, b] of Object.entries(c.biomes)) {
    const w = `biome '${id}'`;
    tileId(b.ground, w);
    if (b.trees) for (const t of [b.trees.tile, ...(b.trees.mix ?? []).map((m) => m.tile)]) tileId(t, w);
    for (const p of b.patches ?? []) tileId(p.tile, w);
    for (const s of b.scatter ?? []) tileId(s.tile, w);
    const wh = b.when;
    if (wh.above === undefined && wh.below === undefined && wh.wetter === undefined && wh.drier === undefined) fallback = true;
  }
  if (!fallback) out.push('biomes: none has an empty `when`, so some land may match no biome (the last one is used)');
  for (const [g, def] of Object.entries(c.world.roads.grades)) tileId(def.tile, `world.roads grade '${g}'`);
  // Water: every tile it names exists, and the numbers make sense.
  const wt = c.world.water;
  const deckLook = (d: DeckLook, where: string): void => {
    for (const t of [d.deck, d.rail, d.post]) tileId(t, where);
    for (const sh of [d.edge, d.newel, d.pier]) if (sh !== undefined) need(SHAPE_LEDGER.includes(sh), where, `shape '${sh}'`);
    need((d.every ?? 3) >= 2, where, 'piers at least 2 m apart');
  };
  for (const [g, def] of Object.entries(c.world.roads.grades)) for (const d of def.bridge ?? []) deckLook(d, `world.roads grade '${g}' bridge`);
  for (const d of wt.town.bridge) deckLook(d, 'world.water town bridge');
  need(wt.town.bridge.length > 0, 'world.water town', 'a bridge');
  for (const r of wt.shore) tileId(r.tile, 'world.water shore');
  deckLook(wt.harbour.pier, 'world.water harbour pier');
  tileId(wt.harbour.quay, 'world.water harbour');
  for (const k of wt.harbour.sites) need(k in c.sites, 'world.water harbour', `site '${k}'`);
  need(wt.rivers.width[0] > 0 && wt.rivers.width[0] <= wt.rivers.width[1], 'world.water rivers', 'width range');
  need(wt.lakes.radius[0] > 0 && wt.lakes.radius[0] <= wt.lakes.radius[1], 'world.water lakes', 'radius range');
  need(wt.span >= 6 && wt.lip > 0 && wt.lip < 0.55, 'world.water', 'span and lip (a bank must be a step a body can climb onto a deck)');
  for (const [k, t] of Object.entries(c.tiles)) {
    if (t.freezesInto !== undefined) tile(t.freezesInto, `tile ${k} (${t.name}) freezesInto`);
    if (t.meltsInto !== undefined) tile(t.meltsInto, `tile ${k} (${t.name}) meltsInto`);
  }
  // Every billboard tile and every thing with a picture is built from parts (or is a loose item).
  for (const [k, t] of Object.entries(c.tiles)) if (t.shape === 'billboard') need(t.sprite !== null && t.sprite in c.art, `tile ${k} (${t.name})`, `art '${t.sprite ?? ''}'`);
  for (const [k, t] of Object.entries(c.things)) if (t.sprite !== null && t.sprite !== 'item') need(t.sprite in c.art, `thing '${k}'`, `art '${t.sprite}'`);
}
