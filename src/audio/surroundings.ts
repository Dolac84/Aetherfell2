// What the ear finds round the listener: fire, water, trees, cold, sand, roofs, people awake and creatures that may call
import type { Entity, ReadonlyTiles, SimState } from '../types';
import { unpackKey, unpackSpot } from '../types';
import { bladesOn } from '../content/tallGrass';
import { TILES } from '../content/tiles';
import { CONTENT, airChill, isNight, rainAt, snowShare, thingDef } from '../content';
import { groundTile } from '../content/matterStates';
import type { AmbientNeed } from './ambientSounds';
import { flamesNear } from './flames';
import type { VoiceProfile } from './sfx';
import { bodiesNear } from '../nearby';

/** A nearby creature that might call out (howl at night, bleat by day). */
export interface Caller {
  x: number;
  y: number;
  voice: VoiceProfile;
}

export interface Surroundings {
  around: Omit<Record<AmbientNeed, number>, 'wind' | 'dry'>;
  callers: Caller[];
  /** People awake with someone beside them to talk to, far enough off that no words come over. */
  talkers: Entity[];
  /** Where the fire is: the sum of each fire's direction (world frame), weighted by how near. */
  fireDir: { x: number; y: number; total: number };
  /** 0..1: how much falling and lying snow swallows what is far off. */
  hush: number;
}

const EAR = {
  fire: 25,
  /** Only the nearest flames are worked out through walls. */
  flames: 8,
  calls: 100,
  talk: { from: 7, to: 45, beside: 3.5, many: 8 },
  /** Height of the land (m) that counts as fully up in the mountains. */
  high: 170,
};
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** `heard`: 0..1 of a sound at a spot that comes through to the listener past any walls. */
export function surroundings(state: SimState, tiles: ReadonlyTiles, me: Entity, voiceOf: (e: Entity) => VoiceProfile | null, heard: (x: number, y: number, z: number) => number): Surroundings {
  const { x: mx, y: my } = me.pos;
  let fire = 0;
  const fireDir = { x: 0, y: 0, total: 0 };
  const burn = (x: number, y: number, size = 1): void => {
    const dx = x - mx;
    const dy = y - my;
    const d = Math.hypot(dx, dy);
    if (d >= EAR.fire) return;
    const w = size / (1 + d * 0.4);
    fire += w;
    fireDir.total += w;
    // A fire right underfoot is all around you: it adds to the level but leans nowhere.
    if (d > 1) {
      fireDir.x += (w * dx) / d;
      fireDir.y += (w * dy) / d;
    }
  };
  for (const k of state.burning) {
    const { x, y } = unpackKey(k);
    burn(x, y);
  }
  for (const k of state.volume.burningCells) {
    const s = unpackSpot(k);
    const c = state.volume.placeOf(s.x, s.y, s.z);
    burn(c.x, c.y);
  }
  for (const f of flamesNear(state, me, EAR.fire).slice(0, EAR.flames)) burn(f.x, f.y, f.size * (f.mine ? 1 : heard(f.x, f.y, f.z)));

  let water = 0;
  let trees = 0;
  let grass = 0;
  let sand = 0;
  let snow = 0;
  let roofs = 0;
  let n = 0;
  for (let a = 0; a < 12; a++) {
    for (const r of [4, 10, 18]) {
      const x = mx + Math.cos(a * 0.52) * r;
      const y = my + Math.sin(a * 0.52) * r;
      const g = tiles.ground(x, y);
      n++;
      if (g < tiles.waterLevel(x, y)) water += 1 / r;
      const floor = TILES[groundTile(tiles, x, y)]?.floor;
      if (floor === 'sand') sand++;
      if (floor === 'snow') snow++;
      if (!state.volume.openSky(x, y, g + 1)) roofs++;
      const kind = tiles.kind(x, y);
      trees += TILES[kind].leafy ?? 0;
      if (bladesOn(kind)?.hides) grass++;
    }
  }

  const callers: Caller[] = [];
  const folk: { o: Entity; d: number }[] = [];
  for (const o of bodiesNear(state, mx, my, EAR.calls)) {
    if (o.dead || !o.ai || o.id === me.id) continue;
    const d = Math.hypot(o.pos.x - mx, o.pos.y - my);
    // Calls come from creatures at a distance; ones in your face growl and cry instead.
    if (d > EAR.calls || o.ai.mode === 'chase' || o.ai.mode === 'spar' || o.ai.mode === 'flee' || o.ai.asleep) continue;
    if (thingDef(CONTENT, o.def).speech) {
      if (d < EAR.talk.to) folk.push({ o, d });
      continue;
    }
    const v = voiceOf(o);
    // Small chatty things (songbirds) sing close by too; bigger ones only call from afar.
    if (v && v.calls !== 'never' && d >= (v.chatty > 2 ? 3 : 12)) callers.push({ x: o.pos.x, y: o.pos.y, voice: v });
  }
  const T = EAR.talk;
  const beside = (a: Entity): boolean => folk.some(({ o: b }) => b !== a && Math.abs(b.z - a.z) < 1.5 && Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y) < T.beside);
  const talkers = folk.filter(({ o, d }) => d >= T.from && beside(o)).map((f) => f.o);

  const chill = airChill(tiles.heat(mx, my), isNight(CONTENT.rules.day, state.weather) ? 1 : 0);
  const falling = snowShare(chill) * Math.min(1, rainAt(CONTENT.sky, state.weather, mx, my, me.z) * 1.5);
  const t = clamp01(trees / 12);
  return {
    around: {
      fire: Math.min(1, fire * 0.3),
      water: Math.min(1, water),
      trees: t,
      grass: clamp01((grass / n) * 2),
      bare: 1 - t,
      cold: clamp01(0.5 + chill * 1.5),
      // A beach is sand too, but it is the sea you hear there.
      sand: water > 0.2 ? 0 : clamp01((sand / n) * 1.5),
      high: clamp01(tiles.ground(mx, my) / EAR.high),
      built: clamp01((roofs / n) * 2.5),
      folk: clamp01(talkers.length / T.many),
    },
    callers,
    talkers,
    fireDir,
    hush: Math.max(falling, (snow / n) * 0.4),
  };
}
