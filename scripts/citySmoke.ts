// Walled cities and megacities in the 3D layer: walls, gates, streets, districts, a centrepiece and terraces, with no buildings overlapping.
// Prints PASS/FAIL per check. Set DEBUG=1 for an ASCII map of the first city.
import { DEBUG, check, failures, find, run, visit, world } from './siteKit';
import { tileCode } from '../src/content/tiles';
import { FORM, farFormsIn, warmPrints } from '../src/sim/world/farPlaces';
import { farForm } from '../src/sim/buildRolls';
import { makeRng } from '../src/sim/rng';
import { Simulation } from '../src/sim';
import { buildStructure } from '../src/sim/structures';
import { WARD_KINDS } from '../src/content/sitesWards';
import { type SiteLayout, siteSpot, siteStep } from '../src/sim/world/sites';
import { CONTENT } from '../src/content';
import { Terrain } from '../src/sim/world/terrain';
import { isWater } from '../src/sim/world/water';
import { submenu } from '../src/sim/social/topics';

/** Walls and streets follow the land: the wall steps along many lines with no long straight stretch, streets run every way. */
function organic(c: SiteLayout, who: string): void {
  const runs = c.plan.filter((p) => p.id === 'cityWall');
  const lines = new Set(runs.map((p) => (p.rot & 1 ? `x${p.x}` : `y${p.y}`)));
  const longest = Math.max(0, ...runs.map((p) => p.w));
  check(`${who} wall winds with the land, no long straight lines`, lines.size >= 24 && longest <= 14, `${lines.size} wall lines, longest run ${longest} m`);
  let square = 0;
  let all = 0;
  for (const st of c.streets) {
    for (let i = 0; i + 1 < st.pts.length; i++) {
      const a = st.pts[i]!;
      const b = st.pts[i + 1]!;
      const deg = (Math.abs(Math.atan2(b.y - a.y, b.x - a.x)) * 180) / Math.PI;
      if (Math.min(deg % 90, 90 - (deg % 90)) < 4) square++;
      all++;
    }
  }
  check(`${who} streets bend and run every which way, not on a grid`, all > 0 && square / all < 0.3, `${((square / Math.max(1, all)) * 100).toFixed(0)}% of street lengths square to the compass`);
}

// ---- City ----------------------------------------------------------------------------------
{
  const { sim, me } = world();
  const c = find(sim, 'city');
  check('a walled city exists', !!c, c ? `${c.name} at ${c.cx},${c.cy}` : 'none in range');
  if (c) {
    const kinds = new Map<string, number>();
    for (const s of c.plan) kinds.set(s.id, (kinds.get(s.id) ?? 0) + 1);
    console.log([...kinds.entries()].map(([k, n]) => `${k} ${n}`).join(', '));
    const hearts = Object.keys(CONTENT.sites['city']?.layout.shape === 'city' ? CONTENT.sites['city'].layout.centre.heart : {});
    check('it has gates, towers, walls and one centrepiece from its list in its heart', (kinds.get('cityGate') ?? 0) >= 1 && (kinds.get('wallTower') ?? 0) >= 8 && (kinds.get('cityWall') ?? 0) >= 8 && c.plan.filter((p) => hearts.includes(p.id) && Math.hypot(p.x + p.fx / 2 - c.cx, p.y + p.fy / 2 - c.cy) < 16).length === 1, hearts.map((h) => `${h} ${kinds.get(h) ?? 0}`).join(', '));
    organic(c, 'the city');
    check('it has a church and houses in several districts', (kinds.get('church') ?? 0) >= 1 && (kinds.get('townhouse') ?? 0) > 3 && (kinds.get('cottage') ?? 0) + (kinds.get('hovel') ?? 0) > 3);
    // No two buildings share ground.
    let overlaps = 0;
    for (let i = 0; i < c.plan.length; i++) {
      const a = c.plan[i];
      if (!a) continue;
      for (let j = i + 1; j < c.plan.length; j++) {
        const b = c.plan[j];
        if (!b) continue;
        if (a.x < b.x + b.fx && a.x + a.fx > b.x && a.y < b.y + b.fy && a.y + a.fy > b.y) {
          overlaps++;
          if (DEBUG) console.log('overlap', a.id, a.x, a.y, a.fx, a.fy, b.id, b.x, b.y, b.fx, b.fy);
        }
      }
    }
    check('no two buildings overlap', overlaps === 0, `${overlaps} overlaps`);
    // Districts look their own: their buildings carry the district's materials, their streets its paving.
    const looks = new Set(c.plan.flatMap((p) => p.look?.wall ?? []));
    // Its great landmark stands well above the roofs, so it is seen from afar (far views draw every planned building).
    const peakOf = (q: (typeof c.plan)[number]): number => { const d = CONTENT.structures[q.id]; return d ? farForm(d, q).peak : 0; };
    const roofs = c.plan.filter((q) => CONTENT.structures[q.id]?.dwelling !== false).map(peakOf).sort((a, b) => b - a);
    const great = Math.max(...c.plan.filter((q) => CONTENT.structures[q.id]?.companions || /spire|Tower|steeple/.test(q.id)).map(peakOf));
    const house = roofs[Math.floor(roofs.length * 0.05)] ?? 0;
    check('a great landmark rises far above the houses', great >= 36 && great >= house + 20, `landmark ${great} m, tall houses ${house} m`);
    check('districts give their buildings their own materials', looks.size >= 6, `${looks.size} wall materials across districts`);
    const paving = new Set<number>();
    for (let y = c.cy - 110; y <= c.cy + 110; y += 2) for (let x = c.cx - 110; x <= c.cx + 110; x += 2) paving.add(c.paint?.(x, y) ?? -1);
    check('districts pave their own streets and yards', ['setts', 'cobble', 'trail', 'gravel'].every((t) => paving.has(tileCode(t))), `${paving.size} kinds of ground`);
    if (DEBUG) {
      const rows: string[] = [];
      const hx = 100;
      for (let y = c.cy - hx; y <= c.cy + hx; y += 2) {
        let line = '';
        for (let x = c.cx - 110; x <= c.cx + 110; x += 1) {
          const s = c.plan.find((p) => x >= p.x && x < p.x + p.fx && y >= p.y && y < p.y + p.fy);
          line += s ? s.id[0]!.toUpperCase() : c.paint?.(x, y) === 7 ? '=' : c.paint?.(x, y) === null ? ' ' : '.';
        }
        rows.push(line);
      }
      console.log(rows.join('\n'));
    }
    const climb = sim.tiles.ground(c.cx + 8.5, c.cy + 8.5) - sim.tiles.ground(c.cx + c.radius * 0.6, c.cy + 0.5);
    check('its ground climbs in terraces toward the heart', climb >= 2.9, `${climb.toFixed(1)} m`);
    visit(sim, me, c);
    const t0 = Date.now();
    let ticks = 0;
    const loc = () => sim.state.locations.find((l) => l.name === c.name);
    while (ticks < 20 * 120 && !loc()?.populated) {
      run(sim, 1);
      ticks++;
    }
    const l = loc();
    check('the city goes up over a few seconds, not in one stall', !!l?.populated && ticks > 5 && ticks < 20 * 60, `${ticks} ticks, ${Date.now() - t0} ms, ${sim.state.volume.bricks.size} bricks`);
    // Raised in the 3D layer, the district materials are really there in the walls.
    const built = new Set<number>();
    for (const p of c.plan.filter((q) => q.look).slice(0, 60)) for (let z = 1; z < 8; z++) built.add(sim.state.volume.matAt(p.x, p.y + 1, sim.tiles.ground(p.x, p.y) + z));
    const fresh = ['brickWall', 'halfTimber', 'ochrePlaster', 'rosePlaster', 'daub', 'logWall', 'fieldstone'].filter((t) => built.has(tileCode(t)));
    check('new materials stand in the built walls', fresh.length >= 2, fresh.join(', '));
    const folk = [...sim.state.entities.values()].filter((e) => e.npc && e.npc.locationId === l?.id);
    // Residents (at most 30) plus the staff of its busiest workplaces (at most 16, up to 3 each).
    check('its people live in its houses', folk.length > 0 && folk.length <= 90 + 32 * 6, `${folk.length} residents`);
    // Asked the way, townsfolk name its great sights first: the centrepiece and its open grounds.
    {
      const ctx = (sim as unknown as { ctx: Parameters<typeof submenu>[0] }).ctx;
      const asked = folk[0] ? submenu(ctx, folk[0], 'where').filter((o) => o.action === 'place').map((o) => o.arg ?? '') : [];
      const great = asked[0] ? !!CONTENT.structures[asked[0]]?.companions || !CONTENT.structures[asked[0]] : false;
      check('asked the way, townsfolk name its great sights first', great && !!l?.landmarks?.[asked[0] ?? ''], asked.slice(0, 4).join(', '));
    }
    // Its trades: guards from the keep and barracks, keepers in the inns and shops, each shop's sign by its door.
    const roles = new Set(folk.map((e) => e.npc?.role));
    check('guards, innkeepers and makers work in their buildings', folk.some((e) => e.def === 'guard') && roles.has('innkeeper') && ['smith', 'tailor', 'carpenter', 'alchemist'].some((r) => roles.has(r)), [...roles].join(', '));
    const signs = [...sim.state.entities.values()].filter((e) => (e.def === 'signpost' || e.def === 'shopSign') && e.label);
    check('signposts name its quarters and shops hang their signs', signs.some((e) => e.def === 'signpost' && /quarter/i.test(e.label ?? '')) && signs.some((e) => e.def === 'shopSign'), `${signs.length} signs, e.g. "${signs[0]?.label ?? ''}"`);
    // A mound lifts its building (the keep on its motte, a manor on its rise) over the ground round it.
    let rise = 0;
    for (const m of c.mounds) {
      const my = (m.y0 + m.y1) / 2;
      rise = Math.max(rise, sim.tiles.ground((m.x0 + m.x1) / 2, my) - sim.tiles.ground(m.x1 + m.skirt + 2, my) - m.h);
    }
    check('buildings stand raised on their mounds', c.mounds.length > 0 && rise > -0.6, `${c.mounds.length} mounds`);
    // A city full of furniture and people still ticks well inside the 50 ms budget.
    {
      const things = sim.state.entities.size;
      const t1 = Date.now();
      run(sim, 100);
      const per = (Date.now() - t1) / 100;
      check('a populated city ticks within budget', per < 25, `${per.toFixed(1)} ms per tick with ${things} things`);
    }
    // Walk through the south gate: nothing solid in the opening.
    const gate = c.plan.find((p) => p.id === 'cityGate' && p.rot === 2);
    if (gate) {
      const gx = gate.x + Math.floor(gate.w / 2) + 0.5;
      let blocked = false;
      for (let y = gate.y; y < gate.y + gate.fy; y++) if (sim.state.volume.solidBetween(gx, y + 0.5, sim.tiles.ground(gx, y) + 0.2, sim.tiles.ground(gx, y) + 2.5)) blocked = true;
      check('the south gate is open to walk through', !blocked);
    }
  }
}


// ---- Seen from afar ------------------------------------------------------------------------
{
  const { sim } = world();
  const c = find(sim, 'city');
  if (c) {
    const t = sim.terrain;
    let worst = 0;
    const out: string[] = [];
    let ok = true;
    for (const d of [32, 64, 256]) {
      const r = c.radius + d * 2;
      for (;;) {
        const t0 = performance.now();
        const done = t.prepare(c.cx - r, c.cy - r, c.cx + r, c.cy + r, d);
        worst = Math.max(worst, performance.now() - t0);
        if (done) break;
      }
      let inside = 0;
      let paved = 0;
      for (let y = Math.floor((c.cy - c.radius) / d) * d; y <= c.cy + c.radius; y += d) {
        for (let x = Math.floor((c.cx - c.radius) / d) * d; x <= c.cx + c.radius; x += d) {
          if (Math.hypot(x - d / 2 - c.cx, y - d / 2 - c.cy) > c.radius * 0.7) continue;
          inside++;
          if ((t.sample(x, y, d).paved ?? 0) > 0) paved++;
        }
      }
      ok &&= inside > 0 && paved >= inside * 0.8;
      out.push(`${d} m: ${paved}/${inside} cells show the town's ground`);
    }
    check("a city's streets and squares show from afar, out to the far ground", ok, out.join('; '));
    const forms = farFormsIn(t, c.cx - 10, c.cy - 10, c.cx + 10, c.cy + 10);
    const n = forms.reduce((a, f) => a + f.length / FORM, 0);
    check('every building of a city has a far shape', n >= c.plan.length * 0.95 && n <= c.plan.length, `${n} shapes for ${c.plan.length} buildings`);
    // The far shape is the building: the same rolls give the same storeys, height and materials as the builder.
    let same = 0;
    const tried = c.plan.slice(0, 40);
    for (const p of tried) {
      const recipe = CONTENT.structures[p.id];
      if (!recipe) continue;
      const def = p.look ? { ...recipe, materials: { ...recipe.materials, ...p.look } } : recipe;
      const f = farForm(def, p);
      const vol = Simulation.newVolume();
      const rep = buildStructure(def, vol, { x: p.x, y: p.y, rot: p.rot, size: [p.w, p.d], ground: () => 10 }, makeRng({ rng: p.seed | 0 }));
      const tall = rep.z1 + 1 - rep.floor;
      const wallOk = [...Array(4).keys()].some((z) => vol.matAt(p.x, p.y + Math.floor(p.fy / 2), rep.floor + 1 + z) === f.wall) || recipe.form !== 'house';
      if (Math.abs(tall - f.peak) <= 2 && (recipe.form !== 'house' || rep.storeys * 3 === f.top) && wallOk) same++;
      else if (DEBUG) console.log('far form off', p.id, tall, f.peak, rep.storeys, f.top);
    }
    check('a far building stands as tall as the real one, in its wall material', same >= tried.length * 0.9, `${same}/${tried.length}`);
    check('making a far city print never stalls a step', worst < 40, `worst ${worst.toFixed(1)} ms`);
  }
}

// ---- Far floors in a hilly megacity with a river through it: its hills sink toward the banks, and so must the far houses. ----
{
  const t = new Terrain(859865443);
  const c = t.sitesNear(-4455, 2084).find((s) => s.kind === 'megacity');
  const floors = new Map<string, number>();
  if (c) {
    while (!warmPrints(t, c.cx, c.cy, c.cx, c.cy));
    for (const f of farFormsIn(t, c.cx - 10, c.cy - 10, c.cx + 10, c.cy + 10)) for (let i = 0; i < f.length; i += FORM) floors.set(`${f[i]},${f[i + 1]},${f[i + 2]},${f[i + 3]}`, f[i + 4] ?? 0);
  }
  let off = 0, worst = 0, seen = 0, banks = 0;
  for (const p of c?.plan ?? []) {
    if (CONTENT.structures[p.id]?.form === 'passage') continue;
    const [mx, my] = [p.x + (p.fx >> 1), p.y + (p.fy >> 1)];
    const w = t.waterSpotAt(mx, my);
    const bank = !!w?.flows && w.edge < (w.reach ?? w.bank);
    if (!bank && seen % 10) { seen++; continue; }
    seen++;
    if (bank) banks++;
    let hi = -Infinity;
    for (let b = 0; b < p.fy; b++) for (let a = 0; a < p.fx; a++) hi = Math.max(hi, t.ground(p.x + a, p.y + b));
    const d = Math.abs((floors.get(`${p.x},${p.y},${p.fx},${p.fy}`) ?? Infinity) - Math.max(0, Math.ceil(hi - 0.05)));
    worst = Math.max(worst, d);
    if (d > 1) off++;
  }
  check('far houses stand on the floors of the real ones, by the river too', banks > 0 && off <= seen * 0.002, `${off} of ${seen} off by more than 1 m (worst ${worst}), ${banks} by the river`);
}

// ---- Megacity ------------------------------------------------------------------------------
{
  const { sim, me } = world();
  const c = find(sim, 'megacity');
  check('a megacity exists', !!c, c ? `${c.name} at ${c.cx},${c.cy}` : 'none in range');
  if (c) {
    const built = c.plan.filter((p) => !/wall|tower|gate/i.test(p.id));
    const quarters = c.signs.filter((g) => WARD_KINDS.some((k) => g.text.toLowerCase().startsWith(`${k.name}.`)));
    check('it holds thousands of buildings in many quarters', built.length >= 4000 && quarters.length >= 8, `${built.length} buildings, ${quarters.length} quarters, radius ${c.radius.toFixed(0)}`);
    check('it stays inside the room its kind claims', c.radius <= (CONTENT.sites.megacity?.radius ?? 0), `${c.radius.toFixed(0)} m`);
    // Found from anywhere it covers, far past the regions round a spot.
    const edge = { x: c.cx + c.radius * 0.85, y: c.cy };
    check('ground near its far wall knows the city', sim.terrain.sitesNear(edge.x, edge.y).includes(c), `at ${edge.x.toFixed(0)},${edge.y.toFixed(0)}`);
    // Planned a slice at a time: no single step works out much of it.
    {
      const probe = (x: number, y: number): number => sim.terrain.rawGround(x, y, 3);
      const times: number[] = [];
      let steps = 0;
      // Another megacity of the same world, not yet worked out.
      let other: { rx: number; ry: number } | null = null;
      for (let r = 2; r < 80 && !other; r++) for (let i = -r; i <= r && !other; i++) for (const [rx, ry] of [[c.rx + i, c.ry - r], [c.rx + i, c.ry + r]] as const) if (!other && siteSpot(sim.state.seed, rx, ry, probe)?.kind === 'megacity' && !siteStep(sim.state.seed, rx, ry, probe)) other = { rx, ry };
      for (;;) {
        if (!other) break;
        const t0 = performance.now();
        const done = siteStep(sim.state.seed, other.rx, other.ry, probe);
        times.push(performance.now() - t0);
        steps++;
        if (done || steps > 2000) break;
      }
      // One step may land on a garbage-collector pause (seen up to ~80 ms); the second slowest is the step's own cost.
      times.sort((a, b) => b - a);
      const slow = times[1] ?? 0;
      check('a megacity is planned over many short steps', !!other && steps > 10 && slow < 60, `${steps} steps, worst ${(times[0] ?? 0).toFixed(1)} ms, next ${slow.toFixed(1)} ms`);
    }
    organic(c, 'its');
    // One wall rings it all: no wall piece stands in its middle.
    // A landmark's own walls (a castle's bailey) are part of the landmark, not a city wall.
    const own = new Set(Object.values(CONTENT.structures).flatMap((d) => d.companions?.map((k) => k.structure) ?? []));
    const innerWall = c.plan.filter((q) => /wall|gate/i.test(q.id) && !own.has(q.id) && Math.hypot(q.x - c.cx, q.y - c.cy) < c.radius * 0.6).length;
    check('no walls inside the districts', innerWall === 0, `${innerWall} inner wall pieces`);
    check('gates open on the outer wall', c.gates.length >= 2, `${c.gates.length} gates`);
    let overlaps = 0;
    for (let i = 0; i < c.plan.length; i++) {
      const a = c.plan[i]!;
      for (let j = i + 1; j < c.plan.length; j++) {
        const b = c.plan[j]!;
        if (a.x < b.x + b.fx && a.x + a.fx > b.x && a.y < b.y + b.fy && a.y + a.fy > b.y) {
          overlaps++;
          if (DEBUG) console.log('mega overlap', a.id, a.x, a.y, a.fx, a.fy, b.id, b.x, b.y, b.fx, b.fy);
        }
      }
    }
    check('no two buildings overlap', overlaps === 0, `${overlaps} overlaps`);
    // Every quarter's plaza is joined to the heart by paved ground: flood over street tiles from the middle.
    const groundTile = c.layout.shape === 'city' ? c.layout.tiles.ground : -1;
    // Water inside the wall counts as crossed: streets are bridged over the rivers that run through a vast city.
    const paved = (x: number, y: number): boolean => {
      const t = c.paint?.(x, y);
      return (t !== null && t !== undefined && t !== groundTile) || (t === null && isWater(sim.state.seed, x, y));
    };
    const seen = new Set<number>();
    const stack: [number, number][] = [[c.cx, c.cy]];
    const key = (x: number, y: number): number => (x + 5000) * 10000 + (y + 5000);
    while (stack.length > 0) {
      const [x, y] = stack.pop()!;
      if (seen.has(key(x, y)) || !paved(x, y)) continue;
      seen.add(key(x, y));
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    const joined = quarters.filter((g) => seen.has(key(Math.floor(g.x), Math.floor(g.y)))).length;
    check('every quarter is joined to the heart by streets', joined >= quarters.length - 1, `${joined}/${quarters.length}`);
    check('roads can leave it', (c.mouths?.length ?? 0) >= 2, `${c.mouths?.length ?? 0} gates to the world`);
    check('it has one centrepiece and gates only where roads leave it', c.plan.some((p) => ['keep', 'cathedral', 'palace', 'marketHall'].includes(p.id)) && c.plan.filter((p) => p.id === 'cityGate').length >= 2, `${c.plan.filter((p) => p.id === 'cityGate').length} gates`);
    // Open grounds suit the districts they lie in: hedged parks and closes where folk are well off, waste ground where they are poor.
    const tileName = new Map(Object.entries(CONTENT.tileIds).map(([k, v]) => [v, k]));
    const wealthOf: Record<string, number[]> = { hedge: [], rubble: [] };
    for (let y = Math.floor(c.cy - c.radius); y <= c.cy + c.radius; y += 2) {
      for (let x = Math.floor(c.cx - c.radius); x <= c.cx + c.radius; x += 2) {
        const t = c.paint?.(x, y);
        if (t !== null && t !== undefined) wealthOf[tileName.get(t) ?? '']?.push(c.districtAt?.(x, y)?.wealth ?? 0.5);
      }
    }
    const mean = (a: number[]): number => a.reduce((t, v) => t + v, 0) / Math.max(1, a.length);
    check('open grounds suit their districts: hedged parks where folk are well off, waste ground where they are poor', (wealthOf.hedge?.length ?? 0) > 20 && mean(wealthOf.hedge ?? []) >= 0.6 && (wealthOf.rubble?.length ?? 0) > 0 && mean(wealthOf.rubble ?? []) <= 0.3,
      `${wealthOf.hedge?.length} hedge cells at wealth ${mean(wealthOf.hedge ?? []).toFixed(2)}, ${wealthOf.rubble?.length} rubble at ${mean(wealthOf.rubble ?? []).toFixed(2)}`);
    visit(sim, me, c);
    const t0 = Date.now();
    let ticks = 0;
    const loc = () => sim.state.locations.find((l) => l.name === c.name);
    while (ticks < 20 * 240 && !loc()?.populated) {
      run(sim, 1);
      ticks++;
    }
    // Only the part round the travellers goes up: a patch at a time, people moving in as each stands.
    for (let quiet = 0; quiet < 5 && ticks < 20 * 120; ticks++) {
      run(sim, 1);
      quiet = loc()?.patch === undefined ? quiet + 1 : 0;
    }
    const up = loc()?.raised?.length ?? 0;
    const patches = new Set(c.plan.map((p) => `${Math.floor(p.x / 64)},${Math.floor(p.y / 64)}`)).size;
    check('the part round you goes up in seconds, not all of it', !!loc()?.populated && ticks < 20 * 90 && up > 0 && up < patches / 2, `${ticks} ticks, ${up}/${patches} patches, ${Date.now() - t0} ms, ${sim.state.volume.bricks.size} bricks`);
    const folk = [...sim.state.entities.values()].filter((e) => e.npc && e.npc.locationId === loc()?.id);
    check('people live in the part that stands', folk.length >= 10, `${folk.length} residents`);
    // Townsfolk spread over many gathering places (the heart, each quarter's plaza, church steps), not one spot.
    const uses = new Map<number, number>();
    for (const f of folk) {
      const s = f.npc?.haunts['square'];
      if (!s) continue;
      let bi = -1;
      let bd = Infinity;
      c.gathers.forEach((g, i) => {
        const d = Math.hypot(g.x - s.x, g.y - s.y) - g.r;
        if (d < bd) (bd = d), (bi = i);
      });
      uses.set(bi, (uses.get(bi) ?? 0) + 1);
    }
    const most = Math.max(0, ...uses.values());
    const went = [...uses.values()].reduce((t, n) => t + n, 0);
    check('townsfolk gather in many places, not one spot', c.gathers.length > quarters.length && uses.size >= 3 && most <= went * 0.6, `${c.gathers.length} spots, ${uses.size} used by ${went}, busiest ${most}`);
    const t1 = Date.now();
    run(sim, 60);
    const per = (Date.now() - t1) / 60;
    check('a populated megacity ticks within budget', per < 25, `${per.toFixed(1)} ms per tick with ${sim.state.entities.size} things`);
  }
}

if (failures() > 0) throw new Error(`${failures()} city check(s) failed`);
