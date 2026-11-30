// Weather checks: rain falls only from thick storm cells the wind carries (a veil seen from afar), dry air never rains, ground stays wet where a shower passed, and damp places breathe fog.
import { CONTENT, airAt, rainAt, setAirWater, soakAt } from '../src/content';
import { AirSmoke } from '../src/render/airSmoke';
import { fogFeed } from '../src/render/airFog';
import type { ReadonlyTiles, WeatherState } from '../src/types';
import { check, failures } from './smokeKit';

const SKY = CONTENT.sky;
const weather = (rain: number, dx = 0, time = 0.5): WeatherState => ({ time, day: 1, wind: { x: 5, y: 0 }, windTarget: { x: 5, y: 0 }, rain, rainTarget: rain, cloud: 0.7, aurora: 0, nextShift: 1e9, drift: { x: dx, y: 0 } });

// Across 60 km, wet air rains under some storm cells and leaves the rest dry.
{
  const w = weather(0.8);
  let wet = 0;
  let dry = 0;
  for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) {
    const r = rainAt(SKY, w, i * 1500, j * 1500);
    if (r > 0.3) wet++;
    else if (r < 0.02) dry++;
  }
  check('wet air rains under thick storm cells and stays dry between them', wet > 40 && dry > 400, `${wet} wet, ${dry} dry of 1600`);
  // The storms ride the wind: what rains at x now rains 3 km downwind once the wind has carried the air 3 km.
  const moved = weather(0.8, 3000);
  let same = 0;
  let n = 0;
  for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) {
    const a = rainAt(SKY, w, i * 1500, j * 1500);
    if (a < 0.3) continue;
    n++;
    if (Math.abs(rainAt(SKY, moved, i * 1500 + 3000, j * 1500) - a) < 0.05) same++;
  }
  check('a storm drifts with the wind, so it is seen coming', n > 0 && same / n > 0.8, `${same}/${n}`);
  check('dry air rains nowhere', Array.from({ length: 400 }, (_, i) => rainAt(SKY, weather(0), i * 1500, (i % 20) * 1500)).every((r) => r === 0));
  // Rain is seen from afar: below a raining cloud the air holds a veil of falling rain; below a dry sky it is clear.
  let veil = 0;
  let clear = 0;
  for (let i = 0; i < 400; i++) {
    const x = i * 1500;
    const y = (i % 20) * 1500;
    const r = rainAt(SKY, w, x, y);
    const d = airAt(SKY, w, x, y, 120).dens;
    if (r > 0.5 && d > 0.005) veil++;
    if (r === 0 && d < 0.001) clear++;
  }
  check('a raining cloud shows a veil of rain beneath it, a dry sky none', veil > 5 && clear > 100, `${veil} veils, ${clear} clear`);
  let soaked = 0;
  let parched = 0;
  for (let i = 0; i < 400; i++) {
    const s = soakAt(w, i * 1500, (i % 20) * 1500);
    if (s > 0.6) soaked++;
    if (s < 0.1) parched++;
  }
  check('open ground stays wet only where a shower has passed', soaked > 20 && parched > 20, `${soaked} soaked, ${parched} dry`);
}

// Fog: a river breathes fog into the cells just above it; the wind rolls it away downwind and it thins slowly.
{
  const tiles = { surface: () => 10, ground: () => 10, peekChunk: () => ({}) } as unknown as ReadonlyTiles;
  const w = weather(0, 0, 0.1);
  // Drawing never builds world: over chunks not in memory the fog feeds nothing and never asks for the ground there.
  {
    const unloaded = { peekChunk: () => undefined, surface: () => { throw new Error('built a chunk'); } } as unknown as ReadonlyTiles;
    const none = new AirSmoke(SKY.fog);
    setAirWater((x) => Math.abs(x) - 4);
    let ok = true;
    try { for (let i = 0; i < 4; i++) none.update(0.25, w, 0, 0, 12, fogFeed(unloaded)); } catch { ok = false; }
    check('fog never builds unloaded world', ok && none.at(w, 0, 0, 12.5) === 0, ok ? 'no ground read' : 'read the ground of an unloaded chunk');
  }
  const fog = new AirSmoke(SKY.fog);
  // A river along x = 0 (setAirWater is the world's hook; here a straight band).
  setAirWater((x) => Math.abs(x) - 4);
  const feed = fogFeed(tiles);
  for (let i = 0; i < 40; i++) fog.update(0.25, w, 0, 0, 12, feed);
  const over = fog.at(w, 0, 0, 12.5);
  const far = fog.at(w, 200, 0, 12.5);
  check('fog gathers over the river, not over dry land', over > 0.05 && far < over * 0.2, `${over.toFixed(3)} over, ${far.toFixed(3)} 200 m off`);
  // Wind 5 m/s for 30 s: the fog bank drifts 150 m downwind and keeps going rather than snapping back to the water.
  const before = over;
  setAirWater(null);
  for (let i = 0; i < 120; i++) {
    w.drift = { x: (w.drift?.x ?? 0) + 5 * 0.25, y: 0 };
    fog.update(0.25, w, 0, 0, 12, fogFeed(tiles));
  }
  const carried = fog.at(w, 150, 0, 12.5);
  const left = fog.at(w, 0, 0, 12.5);
  check('the wind rolls the fog away and it thins slowly', carried > before * 0.3 && left < carried * 0.5, `${carried.toFixed(3)} 150 m downwind, ${left.toFixed(3)} left over the water`);
}
console.log(failures() === 0 ? 'weather checks passed' : `${failures()} weather checks FAILED`);
if (failures() > 0) throw new Error('weather checks failed');
