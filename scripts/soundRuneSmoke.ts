// Checks: the Sound rune: a thrown voice draws people to where it lands, a hush holds steps in, silence stops a chant, speech and witnesses, and it rings ice apart
import { CONTENT, spellFor } from '../src/content';
import { startle } from '../src/sim/ecology/startle';
import { seenBy } from '../src/sim/witness';
import type { Entity, InputSnapshot, RuneId, SimContext, SimEvent } from '../src/types';
import { GROUND_Z, Tile } from '../src/types';
import { CUBE, STONE, check, failures, flatten, gz, openSpot, run, world } from './matterKit';
import { sheetOf } from './smokeKit';

const { sim, me } = world(6161);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const spot = openSpot(sim, me.pos.x, me.pos.y);
const X = Math.floor(spot.x);
const Y = Math.floor(spot.y);
sheetOf(me).runes = [...CONTENT.runeOrder];
sheetOf(me).maxMana = 9999;

function put(e: Entity, x: number, y: number, z: number, angle = 0): void {
  e.pos.x = e.prev.x = x;
  e.pos.y = e.prev.y = y;
  e.z = e.prevZ = z;
  e.vel.x = e.vel.y = e.vz = 0;
  e.angle = angle;
}

/** An empty flat, or a floor of cells over it; returns the height stood at. */
function stage(cell: boolean): number {
  flatten(sim, X, Y, 26, Tile.Flagstone as 0);
  for (const e of [...sim.state.entities.values()]) if (e !== me) sim.state.entities.delete(e.id);
  const g = gz(sim, X, Y);
  for (let k = g - 2; k < g + 10; k++) for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) sim.state.volume.set(X + i, Y + j, k, cell && k === g + 2 ? CUBE : 0, cell && k === g + 2 ? STONE : 0);
  me.status = {};
  me.hp = me.maxHp;
  sheetOf(me).mana = 9999;
  delete me.actor?.aura;
  delete sheetOf(me).channel;
  return cell ? g + 3 : sim.tiles.ground(X + 0.5, Y + 0.5);
}

function castAt(runes: RuneId[], look: Partial<InputSnapshot>): SimEvent[] {
  const wait = (spellFor(CONTENT, runes.join('+'))?.channel ?? 0) + 2;
  return [...run(sim, 1, () => ({ prepare: runes, ...look })), ...run(sim, wait, (i) => ({ cast: i === 0, ...look }))];
}

for (const cell of [false, true]) {
  const where = cell ? 'on a floor of cells' : 'on the ground';

  // ---- Lure: thrown well to the side of a raider who knows of nobody -----------------------------------------------------
  let z = stage(cell);
  put(me, X - 13.5, Y + 0.5, z);
  const raider = ctx.spawn('raider', X + 6.5, Y + 0.5);
  put(raider, X + 6.5, Y + 0.5, z);
  // A post of stone to throw it at, out of the way of both.
  for (let k = 0; k < 6; k++) for (let j = -13; j <= -11; j++) for (let i = -2; i <= 0; i++) sim.state.volume.set(X + i, Y + j, Math.floor(z) - 1 + k, CUBE, STONE);
  const yaw = Math.atan2(-10.5, 13);
  const ev = castAt(['sound', 'bolt'], { yaw, pitch: 0 });
  for (let t = 0; t < 40 && !ev.some((e) => e.type === 'voiceThrown'); t++) ev.push(...run(sim, 1, () => ({ yaw, pitch: 0 })));
  const v = ev.find((e) => e.type === 'voiceThrown');
  check(`a sound bolt calls out where it lands, away from you (${where})`, v?.type === 'voiceThrown' && v.source === me.id && v.text.length > 0 && Math.hypot(v.x - me.pos.x, v.y - me.pos.y) > 6, v?.type === 'voiceThrown' ? `"${v.text}" ${Math.hypot(v.x - me.pos.x, v.y - me.pos.y).toFixed(1)} m off` : 'no voice');
  if (v?.type === 'voiceThrown') {
    put(me, X - 60, Y + 0.5, sim.tiles.ground(X - 60, Y + 0.5));
    const before = Math.hypot(raider.pos.x - v.x, raider.pos.y - v.y);
    let near = before;
    for (let t = 0; t < 400; t++) {
      run(sim, 1, () => ({ yaw }));
      near = Math.min(near, Math.hypot(raider.pos.x - v.x, raider.pos.y - v.y));
    }
    check(`and the raider walks over to it (${where})`, before > 6 && near < 3.5 && raider.hp === raider.maxHp, `${before.toFixed(1)} -> ${near.toFixed(1)} m`);
  }

  // ---- Hush: the same steps behind the same back, with and without the aura ---------------------------------------------
  const heard = (hush: boolean): boolean => {
    z = stage(cell);
    put(me, X + 0.5, Y + 0.5, z);
    if (hush) castAt(['sound', 'aura'], {});
    if (hush) run(sim, 3);
    const got = (me.status['hushed'] ?? 0) > 0;
    if (got !== hush) return true;
    const r = ctx.spawn('raider', X + 6.5, Y + 0.5);
    (sim.state.factions[r.faction] ??= {})[me.faction] = -1;
    if (r.ai) r.ai.think = 1e9;
    run(sim, 1);
    put(r, X + 5.5, Y + 0.5, z);
    put(me, X + 0.5, Y + 0.5, z);
    if (r.ai) delete r.ai.heard;
    me.vel.x = 5;
    startle({ ...ctx, query: ctx.query, heard: [{ type: 'footstep', entity: me.id, x: me.pos.x, y: me.pos.y, surface: 'stone' }] } as SimContext);
    return !!r.ai?.heard;
  };
  check(`running steps are heard from behind (${where})`, heard(false));
  check(`the sound aura holds them in (${where})`, !heard(true));

  // ---- Silence: a hexer struck mid-chant ----------------------------------------------------------------------------------
  z = stage(cell);
  put(me, X + 0.5, Y + 0.5, z);
  const hexer = ctx.spawn('hexer', X + 5.5, Y + 0.5);
  put(hexer, X + 5.5, Y + 0.5, z, Math.PI);
  const sheet = sheetOf(hexer);
  if (hexer.ai) hexer.ai.think = 1e9;
  hexer.freeze = 60;
  castAt(['sound', 'earth', 'bolt'], { yaw: 0, pitch: -0.05 });
  for (let t = 0; t < 30 && !hexer.status['silenced']; t++) {
    hexer.freeze = 5;
    sheet.channel = { spell: 'fire', t: 0 };
    run(sim, 1, () => ({ yaw: 0 }));
  }
  sheet.channel = { spell: 'fire', t: 0 };
  const hushed = run(sim, 1, () => ({ yaw: 0 }));
  check(`a silenced hexer's chant stops in its mouth (${where})`, !!hexer.status['silenced'] && !sheet.channel && hushed.some((e) => e.type === 'fizzle' && e.entity === hexer.id));
  const n = ctx.heard.length;
  ctx.emit({ type: 'say', speaker: hexer.id, text: 'Help!' });
  check(`and it cannot call out (${where})`, ctx.heard.length === n);
}

// ---- A silenced witness raises no cry ---------------------------------------------------------------------------------------
{
  const z = stage(false);
  put(me, X + 0.5, Y + 0.5, z);
  const folk = ctx.spawn('villager', X + 4.5, Y + 0.5);
  run(sim, 1);
  put(folk, X + 4.5, Y + 0.5, z, Math.PI);
  const sees = (): boolean => seenBy(ctx, me.pos.x, me.pos.y, z, me, folk.faction) === folk;
  const plain = sees();
  folk.status['silenced'] = 40;
  check('a villager who sees a deed can cry out, silenced not', plain && !sees());
}

// ---- Ice rings apart; the flagstones beside it do not -----------------------------------------------------------------------
{
  stage(false);
  sim.tiles.setKind(X + 4, Y, Tile.Ice);
  const burst = spellFor(CONTENT, 'sound')?.burst;
  if (burst) sim.state.queues.effects.push({ target: { kind: 'area', x: X + 4.5, y: Y + 0.5, z: sim.tiles.ground(X + 4.5, Y + 0.5), radius: burst.radius }, effects: burst.effects, source: me.id, from: null });
  const ev = run(sim, 1);
  check('sound breaks ice and leaves stone be', ev.some((e) => e.type === 'tileBroken' && e.tile === Tile.Ice) && ev.filter((e) => e.type === 'tileBroken').length === 1 && ctx.matter.get('wear', X + 5, Y, GROUND_Z) === 0);
}

console.log(failures() === 0 ? 'ALL PASS' : `${failures()} FAILED`);
if (failures() > 0) throw new Error('soundRuneSmoke failed');
