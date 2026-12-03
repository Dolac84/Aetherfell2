/**
 * The light and air of the moment: sun path, sky colours, the light on clouds, and the fog, which is the sky at the
 * horizon (or the cloud you stand in) so far land always fades into the sky behind it. Every drawer reads this one Env.
 *
 * `computeEnv` fills an Env in place when handed one (the renderer keeps one and passes it every frame), so a frame
 * allocates none of these tuples. An Env returned to a caller that did not supply one is a fresh object, as before.
 */
import type { SimState } from '../types';
import { CONTENT, airAt, airMoisture, overcastAt, rainAt, soakAt, sunAngle } from '../content';

export interface Env {
  /** Direction towards the main light (sun by day, moon by night), z up. */
  lx: number;
  ly: number;
  lz: number;
  /** Direct light colour (0..~1.2). */
  sunR: number;
  sunG: number;
  sunB: number;
  ambR: number;
  ambG: number;
  ambB: number;
  /** Sky colours (0..255). */
  zenith: [number, number, number];
  horizon: [number, number, number];
  /** Fog colour and distance scale. The fog IS the sky at the horizon (or the cloud you stand in), so far land fades into the sky. */
  fog: [number, number, number];
  fogDist: number;
  /** Light falling on clouds (0..~1.1 per channel): the same light that greys an overcast sky. */
  cloudLit: [number, number, number];
  day: number;
  dusk: number;
  night: number;
  sunAz: number;
  sunEl: number;
  stars: number;
  aurora: number;
  cloud: number;
  rain: number;
  time: number;
  flash: number;
  /** Open sky overhead (sun, stars, clouds) or rock (only lamps and fire light the way). */
  open: boolean;
}

/** An Env with its colour tuples already in place, for reuse. */
export function newEnv(): Env {
  return {
    lx: 0, ly: 0, lz: 1, sunR: 0, sunG: 0, sunB: 0, ambR: 0, ambG: 0, ambB: 0,
    zenith: [0, 0, 0], horizon: [0, 0, 0], fog: [0, 0, 0], fogDist: 0, cloudLit: [0, 0, 0],
    day: 0, dusk: 0, night: 0, sunAz: 0, sunEl: 0, stars: 0, aurora: 0, cloud: 0, rain: 0,
    time: 0, flash: 0, open: true,
  };
}

/** `o = a + (b - a) * t`, written into `o` (which may be `a`). */
function mix3(o: [number, number, number], a: readonly [number, number, number], b: readonly [number, number, number], t: number): [number, number, number] {
  o[0] = a[0] + (b[0] - a[0]) * t;
  o[1] = a[1] + (b[1] - a[1]) * t;
  o[2] = a[2] + (b[2] - a[2]) * t;
  return o;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Sun path, sky and fog colours, and ambient light for the current moment, seen from (x, y, z).
 * `out`: an Env to fill in place (the renderer keeps one and passes it every frame), so a frame allocates none of
 * these tuples; an Env returned to a caller that did not supply one is a fresh object, as before.
 * `sight`: how far the clear air reaches, as a share of the usual (the view distance setting).
 */
export function computeEnv(state: SimState, flash: number, x = 0, y = 0, z = 0, out: Env = newEnv(), sight = 1): Env {
  const realm = CONTENT.realms[state.realm];
  if (realm && !realm.sky) {
    // Under the land: no sun, moon, stars or weather; a dim tinted dark and a short sight.
    const [fr, fg, fb] = realm.fog;
    const a = realm.ambient;
    for (const t of [out.zenith, out.horizon, out.fog]) {
      t[0] = fr;
      t[1] = fg;
      t[2] = fb;
    }
    out.lx = 0; out.ly = 0.3; out.lz = 0.95; out.sunR = 0; out.sunG = 0; out.sunB = 0;
    out.ambR = a * (fr / 24 + 0.5); out.ambG = a * (fg / 24 + 0.5); out.ambB = a * (fb / 24 + 0.6);
    out.fogDist = realm.fogDist;
    out.cloudLit[0] = 0; out.cloudLit[1] = 0; out.cloudLit[2] = 0;
    out.day = 0; out.dusk = 0; out.night = 1; out.sunAz = 0; out.sunEl = -1;
    out.stars = 0; out.aurora = 0; out.cloud = 0; out.rain = 0;
    out.time = state.weather.time; out.flash = 0; out.open = false;
    return out;
  }
  const w = state.weather;
  const C = CONTENT.sky.colours;
  // Rain is local (only under storm cells): what matters is the rain where you stand.
  const rain = rainAt(CONTENT.sky, w, x, y);
  // Overcast is local too: the clouds overhead.
  const cloud = overcastAt(CONTENT.sky, w, x, y);
  const a = sunAngle(CONTENT.rules.day, w.time);
  const sunEl = Math.sin(a);
  const sunAz = Math.cos(a) >= 0 ? 0.35 : Math.PI - 0.35;
  const day = clamp01((sunEl + 0.1) / 0.35);
  const dusk = clamp01(1 - Math.abs(sunEl) * 4) * (1 - cloud * 0.6);
  const night = 1 - day;
  const overcast = clamp01(cloud * 0.6 + rain * 0.5);

  const zenith = out.zenith;
  const horizon = out.horizon;
  mix3(zenith, C.zenith.night, C.zenith.day, day);
  mix3(horizon, C.horizon.night, C.horizon.day, day);
  mix3(zenith, zenith, C.zenith.dusk, dusk * 0.5);
  mix3(horizon, horizon, C.horizon.dusk, dusk * 0.75);
  // One light for the cloud deck: what greys an overcast sky also lights each cloud.
  const light = 0.16 + day * 0.84;
  const cloudLit = out.cloudLit;
  cloudLit[0] = (0.86 + dusk * 0.12) * light;
  cloudLit[1] = (0.86 - dusk * 0.16) * light;
  cloudLit[2] = (0.89 - dusk * 0.27) * light;
  const grey: [number, number, number] = [C.overcast[0] * cloudLit[0] / 0.86, C.overcast[1] * cloudLit[1] / 0.86, C.overcast[2] * cloudLit[2] / 0.89];
  mix3(zenith, zenith, grey, overcast * 0.8);
  mix3(horizon, horizon, grey, overcast * 0.7);

  const useSun = sunEl > -0.05;
  const el = useSun ? Math.max(0.05, sunEl) : Math.max(0.15, -sunEl);
  const lx = Math.cos(useSun ? sunAz : sunAz + Math.PI) * Math.cos(Math.asin(el));
  const ly = 0.3;
  const lz = el;
  const ll = Math.hypot(lx, ly, lz);
  const sunPow = useSun ? clamp01(sunEl * 4 + 0.3) * (1 - overcast * 0.75) : 0.18 * (1 - overcast);
  const warm = dusk;
  const sunR = useSun ? (0.95 + warm * 0.2) * sunPow : 0.32 * sunPow;
  const sunG = useSun ? (0.88 - warm * 0.18) * sunPow : 0.4 * sunPow;
  const sunB = useSun ? (0.78 - warm * 0.4) * sunPow : 0.62 * sunPow;
  const amb = 0.2 + day * 0.27;
  const fl = flash * 0.9;
  // Ground mist: thick over damp land and after rain, mostly at night and dusk (the same moisture the clouds follow).
  let fogDist = 3400 * sight * (1 - rain * 0.72) * (1 - night * 0.45) * (1 - 0.55 * Math.min(1, Math.max(0, (airMoisture(x, y) - 0.45) * 2.5) + soakAt(w, x, y) * 0.5) * (0.3 + 0.7 * Math.max(night, dusk)));
  // The fog starts as the horizon's colour, in its own tuple (the horizon is read on its own by the sky pass).
  const fog = out.fog;
  fog[0] = horizon[0];
  fog[1] = horizon[1];
  fog[2] = horizon[2];
  // Standing in a cloud (a high peak in low cloud): the sight shortens to what the cloud lets through, in the cloud's colour.
  // The same air cells the clouds are drawn from: in any layer (low cloud, ground mist) the sight shortens.
  const air = airAt(CONTENT.sky, w, x, y, z);
  if (air.dens > 0.01) {
    const d = Math.min(1, air.dens);
    fogDist = Math.min(fogDist, Math.max(30, 3 / (CONTENT.sky.air.ext * d)));
    const c: [number, number, number] = [255 * air.lite * cloudLit[0], 255 * air.lite * cloudLit[1], 255 * air.lite * cloudLit[2]];
    mix3(fog, fog, c, Math.min(1, d * 1.5));
  }
  out.lx = lx / ll;
  out.ly = ly / ll;
  out.lz = lz / ll;
  out.sunR = sunR;
  out.sunG = sunG;
  out.sunB = sunB;
  out.ambR = amb * (0.85 + night * 0.05) + fl;
  out.ambG = amb * (0.9 + night * 0.08) + fl;
  out.ambB = amb * (1.05 + night * 0.5) + fl;
  out.fogDist = fogDist;
  out.day = day;
  out.dusk = dusk;
  out.night = night;
  out.sunAz = sunAz;
  out.sunEl = sunEl;
  out.stars = clamp01(-sunEl * 5) * (1 - cloud);
  out.aurora = w.aurora * clamp01(-sunEl * 4) * (1 - cloud);
  out.cloud = cloud;
  out.rain = rain;
  out.time = w.time;
  out.flash = flash;
  out.open = true;
  return out;
}
