/**
 * The light and air of the moment: sun path, sky colours, the light on clouds, and the fog, which is the sky at the
 * horizon (or the cloud you stand in) so far land always fades into the sky behind it. Every drawer reads this one Env.
 */
import type { SimState } from '../types';
import { CONTENT, latticeRealmDef, overcastAt, rainAt, sunAngle, sunHeight } from '../content';
import { skylightsNear } from '../sim/world/skylights';
import { underFloor } from '../sim/world/underSpot';
import { FLASH_LIGHT } from '../content/flashLight';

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
  /** Light falling on clouds (0..~1 per channel): the same light that greys an overcast sky. */
  cloudLit: [number, number, number];
  day: number;
  dusk: number;
  night: number;
  sunAz: number;
  sunEl: number;
  /** Where the sun and the moon are drawn (unit, z up; under the horizon once set). The light comes from one of them, so the disc, its rays, shadows, glints and lit cloud edges all agree. */
  sunDir: [number, number, number];
  moonDir: [number, number, number];
  stars: number;
  aurora: number;
  cloud: number;
  rain: number;
  /** Share of the falling rain that is snow here (0..1, set by the renderer from the air's chill). */
  snow: number;
  time: number;
  flash: number;
  /** Open sky overhead (sun, stars, clouds) or rock (only lamps and fire light the way). */
  open: boolean;
  /**
   * Under rock near a skylight (sim/world/skylights.ts): the sun or moon light that falls down its shaft (0 elsewhere,
   * and on open land, where `sunR..` light all), the soft sky light that spills round each hole's foot (`holes`, lit
   * in `fill`), and the sky of the land above, seen up the shaft; `skyZ`, the height a ray must climb to up a shaft to
   * reach the sky (the top of the nearest shafts' rock). `splash`: rain to splash wherever the sky is open,
   * though not on you (set by the renderer).
   */
  through: [number, number, number];
  fill: [number, number, number];
  holes: { x: number; y: number; z: number; radius: number }[];
  skyZ: number;
  above: Env | null;
  splash: number;
}

function mix3(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** A point on the sun's (or moon's) daily arc at height `e` (-1..1) on side `az`, tilted a little off the east-west line. */
function arcDir(e: number, az: number): [number, number, number] {
  const x = Math.cos(az) * Math.sqrt(Math.max(0, 1 - e * e));
  const l = Math.hypot(x, 0.3, e);
  return [x / l, 0.3 / l, e / l];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Sun path, sky and fog colours, and ambient light for the current moment, seen from (x, y). */
/** `sight`: how far the clear air reaches, as a share of the usual (the view distance setting). */
export function computeEnv(state: SimState, flash: number, x = 0, y = 0, sight = 1, z = 0): Env {
  const realm = CONTENT.realms[state.realm];
  if (realm && !realm.sky) {
    // Under the land: no sun, moon, stars or weather; a dim tinted dark and a short sight.
    const [fr, fg, fb] = realm.fog;
    const a = realm.ambient;
    const fogc: [number, number, number] = [fr, fg, fb];
    const out: Env = {
      lx: 0, ly: 0.3, lz: 0.95, sunR: 0, sunG: 0, sunB: 0,
      ambR: a * (fr / 24 + 0.5), ambG: a * (fg / 24 + 0.5), ambB: a * (fb / 24 + 0.6),
      zenith: fogc, horizon: fogc, fog: fogc, fogDist: realm.fogDist, cloudLit: [0, 0, 0],
      day: 0, dusk: 0, night: 1, sunAz: 0, sunEl: -1, sunDir: [0, 0, -1], moonDir: [0, 0, -1], stars: 0, aurora: 0, cloud: 0, rain: 0, snow: 0,
      time: state.weather.time, flash: 0, open: false, through: [0, 0, 0], fill: [0, 0, 0], holes: [], skyZ: -1e9, above: null, splash: 0,
    };
    const S = realm.lattice?.skylights;
    return S ? skylit(out, S, state, flash, x, y, sight, z) : out;
  }
  return openEnv(state, flash, x, y, sight, z);
}

type SkylightDef = NonNullable<NonNullable<(typeof CONTENT.realms)[string]['lattice']>['skylights']>;

/** Under rock, near skylights: the light of the land above comes down their shafts (the sun by day, the moon by night). */
function skylit(out: Env, S: SkylightDef, state: SimState, flash: number, x: number, y: number, sight: number, z: number): Env {
  const near = skylightsNear(state.seed, x, y, S.light.reach);
  if (!near.length) return out;
  const above = openEnv(state, flash, x, y, sight, z);
  let k = 0;
  const floor = underFloor();
  const shell = latticeRealmDef(CONTENT)?.lattice?.shell ?? 2;
  for (const s of near) {
    k = Math.max(k, 1 - smooth(S.light.reach * 0.4, S.light.reach, Math.hypot(s.cx - x, s.cy - y) - s.r));
    out.holes.push({ x: s.cx, y: s.cy, z: floor + s.ceil - 0.5, radius: S.light.fill.radius });
    out.skyZ = Math.max(out.skyZ, floor + Math.round(s.ceil) + shell + S.chimney);
  }
  // Sun by day, the moon's cool light by night, thinned by cloud; both come in only while high enough to reach down.
  const t = clamp01((above.sunEl + 0.12) / 0.2);
  const dim = 1 - Math.min(0.85, above.cloud * 0.6 + above.rain * 0.4);
  const [mr, mg, mb] = S.light.moon;
  const sun = S.light.sun;
  out.through = [k * (above.sunR * sun * t + mr * (1 - t) * dim), k * (above.sunG * sun * t + mg * (1 - t) * dim), k * (above.sunB * sun * t + mb * (1 - t) * dim)];
  const g = S.light.fill.gain * dim * k;
  const sky = (i: number): number => ((above.zenith[i] ?? 0) / 255) * t + (S.light.moon[i] ?? 0) * 0.5 * (1 - t);
  out.fill = [sky(0) * g, sky(1) * g, sky(2) * g];
  out.lx = above.lx;
  out.ly = above.ly;
  out.lz = above.lz;
  out.rain = above.rain;
  out.above = above;
  return out;
}

function smooth(a: number, b: number, v: number): number {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** The light and air under the open sky. */
function openEnv(state: SimState, flash: number, x: number, y: number, sight: number, z: number): Env {
  const w = state.weather;
  const C = CONTENT.sky.colours;
  // Rain is local (only under storm cells): what matters is the rain where you stand.
  const rain = rainAt(CONTENT.sky, w, x, y, z);
  // Overcast is local too: the clouds overhead.
  const cloud = overcastAt(CONTENT.sky, w, x, y);
  const a = sunAngle(CONTENT.rules.day, w.time);
  const sunEl = sunHeight(CONTENT.rules.day, w);
  // Round by the side, never a jump at noon: a winter sun is not overhead then.
  const sunAz = Math.atan2(0.36, Math.cos(a));
  const day = clamp01((sunEl + 0.1) / 0.35);
  const dusk = clamp01(1 - Math.abs(sunEl) * 4) * (1 - cloud * 0.6);
  const night = 1 - day;
  const overcast = clamp01(cloud * 0.6 + rain * 0.5);

  const rgb = (c: readonly [number, number, number]): [number, number, number] => [c[0], c[1], c[2]];
  let zenith = mix3(rgb(C.zenith.night), rgb(C.zenith.day), day);
  let horizon = mix3(rgb(C.horizon.night), rgb(C.horizon.day), day);
  zenith = mix3(zenith, rgb(C.zenith.dusk), dusk * 0.5);
  horizon = mix3(horizon, rgb(C.horizon.dusk), dusk * 0.75);
  // One light for the cloud deck: what greys an overcast sky also lights each cloud.
  const light = 0.16 + day * 0.84;
  const cloudLit: [number, number, number] = [(0.86 + dusk * 0.12) * light, (0.86 - dusk * 0.16) * light, (0.89 - dusk * 0.27) * light];
  const grey: [number, number, number] = [C.overcast[0] * cloudLit[0] / 0.86, C.overcast[1] * cloudLit[1] / 0.86, C.overcast[2] * cloudLit[2] / 0.89];
  zenith = mix3(zenith, grey, overcast * 0.8);
  horizon = mix3(horizon, grey, overcast * 0.7);

  const useSun = sunEl > -0.05;
  const [lx, ly, lz] = useSun ? arcDir(Math.max(0.05, sunEl), sunAz) : arcDir(Math.max(0.15, -sunEl), sunAz + Math.PI);
  // Morning and afternoon light: a little warmer and weaker while the sun is low, plain at noon.
  const L = CONTENT.sky.sun.low;
  const low = (1 - clamp01(sunEl / L.below)) ** 2 * (1 - overcast);
  const sunPow = useSun ? clamp01(sunEl * 4 + 0.3) * (1 - overcast * 0.75) * (1 - L.dim * low) : 0.18 * (1 - overcast);
  const warm = Math.max(dusk, L.warm * low);
  const sunR = useSun ? (0.95 + warm * 0.2) * sunPow : 0.32 * sunPow;
  const sunG = useSun ? (0.88 - warm * 0.18) * sunPow : 0.4 * sunPow;
  const sunB = useSun ? (0.78 - warm * 0.4) * sunPow : 0.62 * sunPow;
  // Cloud takes the direct sun away and spreads part of it back as fill from the whole sky.
  const amb = 0.2 + day * 0.27 * (1 + overcast * CONTENT.sky.overcastFill);
  const fl = flash * FLASH_LIGHT.ambient;
  // Only the haze of clear air: mist, cloud and rain thin the sight where they really are, drawn as volumes by the cloud march.
  const aurora = w.aurora * clamp01(-sunEl * 4) * (1 - cloud);
  const A = CONTENT.sky.nightSky.aurora;
  const glow = (i: 0 | 1 | 2): number => (A.low[i] / 255) * A.light * aurora;
  const fogDist = 3400 * sight * (1 - night * 0.45);
  const fog = horizon;
  return {
    lx,
    ly,
    lz,
    sunR,
    sunG,
    sunB,
    ambR: amb * (0.85 + night * 0.05) + fl + glow(0),
    ambG: amb * (0.9 + night * 0.08) + fl + glow(1),
    ambB: amb * (1.05 + night * 0.5) + fl + glow(2),
    zenith,
    horizon,
    fog,
    fogDist,
    cloudLit: [cloudLit[0] + glow(0) * 1.5, cloudLit[1] + glow(1) * 1.5, cloudLit[2] + glow(2) * 1.5],
    day,
    dusk,
    night,
    sunAz,
    sunEl,
    sunDir: arcDir(sunEl, sunAz),
    moonDir: arcDir(-sunEl, sunAz + Math.PI),
    stars: clamp01(-sunEl * 5) * (1 - cloud),
    aurora,
    cloud,
    rain,
    snow: 0,
    time: w.time,
    flash,
    open: true,
    through: [0, 0, 0],
    fill: [0, 0, 0],
    holes: [],
    skyZ: -1e9,
    above: null,
    splash: 0,
  };
}

/** Seconds the light takes to pass from one realm's into the next's. */
const REALM_EASE = 2.5;

/** Eases the light from one realm into the next (eyes adjusting), so walking from one into the other shows no jump. */
class RealmEase {
  private realm = '';
  private from: Env | null = null;
  private at = 0;
  private last: Env | null = null;
  /** 0..1: how far the light has come into the current realm's. */
  share = 1;

  step(realm: string, env: Env, now: number, over = REALM_EASE): Env {
    if (this.realm && realm !== this.realm && this.last) {
      this.from = this.last;
      this.at = now;
    }
    this.realm = realm;
    this.share = this.from ? Math.min(1, (now - this.at) / over) : 1;
    const out = this.from && this.share < 1 ? blendEnv(this.from, env, this.share) : env;
    if (this.share >= 1) this.from = null;
    this.last = out;
    return out;
  }
}

export const realmEase = new RealmEase();

function blendEnv(a: Env, b: Env, t: number): Env {
  const out = { ...b } as unknown as Record<string, unknown>;
  const from = a as unknown as Record<string, unknown>;
  for (const [k, y] of Object.entries(b)) {
    if (k === 'skyZ') continue; // a height, not a light: the new realm's from the first frame
    const x = from[k];
    if (typeof x === 'number' && typeof y === 'number') out[k] = x + (y - x) * t;
    else if (Array.isArray(x) && Array.isArray(y)) out[k] = y.map((v: number, i) => (typeof x[i] === 'number' ? (x[i] as number) + (v - (x[i] as number)) * t : v));
  }
  return out as unknown as Env;
}
