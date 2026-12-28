// The instrument table: every voice with how it is played and the traits the band, the orchestra and the cues choose by (never instrument ids).
import { drip, hollowWind, rise, scrape, throatSong, whisper, windDrone } from './patchesLive';
import type { LayerRole } from './styleTypes';
import type { Patch } from './synth';
import { hit, hold, pluck, roll } from './voices';

/**
 * tone: plays the pitch it is given. drum: unpitched hit. tuned: a drum that follows the chord root.
 * fx: a swoosh, boom or swell (pitch barely matters).
 */
export type InstrumentKind = 'tone' | 'drum' | 'tuned' | 'fx';
/** What it is made of and how it is sounded; its players' habits go with it (articulation.ts). */
export type Family = 'plucked' | 'hammered' | 'bowed' | 'wind' | 'reed' | 'brass' | 'voice' | 'keys' | 'bell' | 'skin' | 'wood' | 'metal' | 'pad' | 'air' | 'fx';
export type Mood = 'warm' | 'dark' | 'epic' | 'tender' | 'wild' | 'holy' | 'eerie' | 'festive' | 'cold' | 'bright' | 'folk';

export interface Instrument {
  patch: Patch;
  kind: InstrumentKind;
  family: Family;
  /** Lowest and highest MIDI note where it sounds like itself. */
  range: readonly [number, number];
  /** What it plays well in a band. */
  parts: readonly LayerRole[];
  mood: readonly Mood[];
  /** A whole section or a room-filling sound, spread wide; the rest are one player in one place. */
  many?: boolean;
  /** Rolls into the next section on the last beats of a phrase. */
  roll?: boolean;
  /** Seconds between the strings of a chord as a hand spreads it (plucked and hammered only). */
  strum?: number;
}

type Traits = Pick<Instrument, 'family' | 'range' | 'parts' | 'mood'> & Partial<Pick<Instrument, 'roll' | 'strum' | 'many'>>;

const tone = (t: Traits, patch: Patch): Instrument => ({ ...t, patch, kind: 'tone' });
const drum = (family: Family, mood: readonly Mood[], patch: Patch, rolls = false): Instrument => ({ family, mood, patch, kind: 'drum', range: [60, 60], parts: ['perc'], roll: rolls });
const tuned = (family: Family, range: readonly [number, number], mood: readonly Mood[], patch: Patch, rolls = false): Instrument => ({ family, range, mood, patch, kind: 'tuned', parts: ['perc'], roll: rolls });
const fx = (mood: readonly Mood[], patch: Patch): Instrument => ({ family: 'fx', mood, patch, kind: 'fx', range: [36, 84], parts: ['texture'] });

export const INSTRUMENTS = {
  // Plucked and hammered strings.
  harp: tone({ family: 'plucked', range: [36, 91], parts: ['arp', 'counter', 'texture', 'ostinato'], mood: ['tender', 'holy', 'bright'], strum: 0.03 }, pluck('harp')),
  lute: tone({ family: 'plucked', range: [43, 76], parts: ['arp', 'melody', 'ostinato', 'stab'], mood: ['warm', 'folk'], strum: 0.018 }, pluck('lute')),
  lyre: tone({ family: 'plucked', range: [48, 81], parts: ['arp', 'ostinato', 'counter'], mood: ['tender', 'folk', 'holy'], strum: 0.025 }, pluck('lyre')),
  oud: tone({ family: 'plucked', range: [41, 74], parts: ['melody', 'arp', 'ostinato'], mood: ['dark', 'warm', 'folk'], strum: 0.018 }, pluck('oud')),
  theorbo: tone({ family: 'plucked', range: [29, 64], parts: ['bass', 'arp'], mood: ['dark', 'warm'], strum: 0.03 }, pluck('theorbo')),
  pluckBass: tone({ family: 'plucked', range: [28, 55], parts: ['bass'], mood: ['warm', 'folk'], strum: 0.01 }, pluck('pluckBass')),
  psaltery: tone({ family: 'plucked', range: [55, 88], parts: ['arp', 'melody', 'counter'], mood: ['bright', 'holy', 'cold'], strum: 0.02 }, pluck('psaltery')),
  pizzicato: tone({ family: 'plucked', range: [36, 84], parts: ['ostinato', 'bass', 'arp', 'stab'], mood: ['bright', 'festive'], strum: 0.01 }, pluck('pizzicato')),
  dulcimer: tone({ family: 'hammered', range: [48, 84], parts: ['arp', 'ostinato', 'melody'], mood: ['bright', 'folk', 'festive'], strum: 0.012 }, pluck('dulcimer')),
  cimbalom: tone({ family: 'hammered', range: [43, 84], parts: ['arp', 'ostinato', 'melody'], mood: ['dark', 'wild', 'folk'], strum: 0.012 }, pluck('cimbalom')),
  // Struck bars, tines and bells.
  marimba: tone({ family: 'wood', range: [41, 84], parts: ['ostinato', 'arp', 'counter'], mood: ['warm', 'wild'] }, pluck('marimba')),
  kalimba: tone({ family: 'keys', range: [55, 86], parts: ['arp', 'ostinato', 'counter'], mood: ['warm', 'tender', 'bright'], strum: 0.02 }, pluck('kalimba')),
  celesta: tone({ family: 'keys', range: [60, 96], parts: ['arp', 'counter', 'texture'], mood: ['bright', 'cold', 'tender'] }, pluck('celesta')),
  musicBox: tone({ family: 'keys', range: [64, 96], parts: ['melody', 'arp', 'texture'], mood: ['eerie', 'tender', 'cold'] }, pluck('musicBox')),
  bell: tone({ family: 'bell', range: [55, 91], parts: ['texture', 'counter'], mood: ['holy', 'cold', 'eerie'] }, pluck('bell')),
  handbell: tone({ family: 'bell', range: [60, 91], parts: ['texture', 'counter', 'arp'], mood: ['holy', 'bright'] }, pluck('handbell')),
  tubularBell: tone({ family: 'bell', range: [55, 79], parts: ['texture', 'stab'], mood: ['holy', 'epic', 'dark'] }, pluck('tubularBell')),
  glass: tone({ family: 'bell', many: true, range: [60, 91], parts: ['pad', 'texture', 'counter'], mood: ['eerie', 'cold', 'holy'] }, hold('glass', { rise: [0.1, 0.4, 0.8], settle: 0.5, sustain: 0.8, release: 1.5 })),
  bowl: tone({ family: 'bell', many: true, range: [48, 79], parts: ['drone', 'texture'], mood: ['holy', 'eerie'] }, hold('bowl', { rise: [0.5, 0.1, 1], settle: 1, sustain: 0.7, release: 2.5 })),
  // Bowed.
  strings: tone({ family: 'bowed', many: true, range: [43, 88], parts: ['pad', 'counter', 'melody', 'stab'], mood: ['tender', 'epic', 'warm'] }, hold('strings', { rise: [0.2, 0.2, 1.1], settle: 0.6, release: 1.1, swells: 0.35 })),
  tremolo: tone({ family: 'bowed', many: true, range: [43, 86], parts: ['pad', 'stab', 'texture'], mood: ['eerie', 'cold', 'epic'] }, hold('tremolo', { rise: [0.1, 0.3, 1.4], settle: 0.4, sustain: 0.9, release: 0.7, swells: 0.8, bright: 0.4 })),
  spiccato: tone({ family: 'bowed', many: true, range: [40, 84], parts: ['ostinato', 'stab', 'bass'], mood: ['epic', 'wild'] }, hold('strings', { rise: [0.008, 0, 0.01], settle: 0.08, sustain: 0.4, release: 0.09, bright: 0.6, most: 0.12, db: 11 })),
  fiddle: tone({ family: 'bowed', range: [55, 88], parts: ['melody', 'counter', 'ostinato'], mood: ['folk', 'festive', 'wild'] }, hold('fiddle', { rise: [0.035, 0, 0.05], settle: 0.15, release: 0.13 })),
  nyckelharpa: tone({ family: 'bowed', range: [50, 81], parts: ['melody', 'counter'], mood: ['tender', 'cold', 'folk'] }, hold('nyckelharpa', { rise: [0.05, 0, 0.07], settle: 0.2, release: 0.45 })),
  gamba: tone({ family: 'bowed', range: [38, 74], parts: ['melody', 'counter', 'bass'], mood: ['tender', 'dark', 'warm'] }, hold('gamba', { rise: [0.08, 0, 0.1], settle: 0.25, sustain: 0.78, release: 0.3, bright: 0.4 })),
  cello: tone({ family: 'bowed', many: true, range: [36, 69], parts: ['melody', 'counter', 'bass', 'pad'], mood: ['tender', 'dark', 'warm'] }, hold('cello', { rise: [0.05, 0.1, 0.25], release: 0.4, swells: 0.3 })),
  bowedBass: tone({ family: 'bowed', range: [28, 55], parts: ['bass', 'drone'], mood: ['dark', 'epic'] }, hold('bowedBass', { rise: [0.05, 0.05, 0.15], settle: 0.25, sustain: 0.78, release: 0.25 })),
  hurdyGurdy: tone({ family: 'bowed', range: [50, 79], parts: ['melody', 'drone'], mood: ['folk', 'wild', 'dark'] }, hold('hurdyGurdy', { rise: [0.05, 0, 0.07], settle: 0.2, release: 0.2 })),
  // Blown.
  flute: tone({ family: 'wind', range: [60, 93], parts: ['melody', 'counter', 'texture'], mood: ['tender', 'bright', 'folk'] }, hold('flute', { rise: [0.05, 0, 0.07], settle: 0.2, sustain: 0.82, release: 0.18 })),
  ocarina: tone({ family: 'wind', range: [57, 84], parts: ['melody', 'counter'], mood: ['tender', 'warm', 'eerie'] }, hold('ocarina', { rise: [0.09, 0, 0.12], settle: 0.3, sustain: 0.78, release: 0.35, bright: 0.3 })),
  lowWhistle: tone({ family: 'wind', range: [50, 79], parts: ['melody', 'counter'], mood: ['folk', 'tender', 'wild'] }, hold('lowWhistle', { rise: [0.03, 0, 0.05], settle: 0.2, sustain: 0.82, release: 0.2 })),
  panpipe: tone({ family: 'wind', range: [55, 86], parts: ['melody', 'counter', 'arp'], mood: ['wild', 'folk', 'warm'] }, hold('panpipe', { rise: [0.03, 0, 0.05], settle: 0.2, sustain: 0.75, release: 0.2 })),
  boneFlute: tone({ family: 'wind', range: [57, 84], parts: ['melody', 'texture'], mood: ['eerie', 'cold', 'wild'] }, hold('boneFlute', { rise: [0.06, 0, 0.09], settle: 0.2, sustain: 0.75, release: 0.3 })),
  organ: tone({ family: 'wind', range: [36, 84], parts: ['pad', 'drone', 'stab', 'counter'], mood: ['holy', 'dark', 'epic'] }, hold('organ', { rise: [0.03, 0, 0.04], settle: 0.1, sustain: 0.95, release: 0.18 })),
  duduk: tone({ family: 'reed', range: [50, 74], parts: ['melody', 'counter'], mood: ['tender', 'dark', 'eerie'] }, hold('duduk', { rise: [0.1, 0, 0.12], release: 0.35, bright: 0.4 })),
  chalumeau: tone({ family: 'reed', range: [48, 79], parts: ['melody', 'counter', 'pad'], mood: ['warm', 'tender', 'dark'] }, hold('chalumeau', { rise: [0.045, 0.02, 0.1], settle: 0.2, release: 0.16, bright: 0.4 })),
  shawm: tone({ family: 'reed', range: [55, 81], parts: ['melody', 'stab'], mood: ['festive', 'wild', 'folk'] }, hold('shawm', { rise: [0.03, 0, 0.04], settle: 0.15, release: 0.12 })),
  reed: tone({ family: 'reed', range: [52, 81], parts: ['melody', 'counter'], mood: ['folk', 'wild'] }, hold('reed', { rise: [0.025, 0, 0.03], settle: 0.2, release: 0.12 })),
  pipes: tone({ family: 'reed', range: [58, 79], parts: ['melody'], mood: ['wild', 'folk', 'festive'] }, hold('pipes', { rise: [0.012, 0, 0.015], settle: 0.1, sustain: 1, release: 0.07 })),
  horn: tone({ family: 'brass', many: true, range: [41, 77], parts: ['melody', 'counter', 'pad', 'stab'], mood: ['epic', 'warm'] }, hold('horn', { rise: [0.04, 0.08, 0.12], release: 0.25, swells: 0.3 })),
  trumpet: tone({ family: 'brass', range: [55, 82], parts: ['melody', 'counter', 'stab'], mood: ['epic', 'bright', 'festive'] }, hold('trumpet', { rise: [0.02, 0.03, 0.06], settle: 0.25, release: 0.16, swells: 0.35 })),
  trombones: tone({ family: 'brass', many: true, range: [34, 62], parts: ['pad', 'bass', 'stab', 'counter'], mood: ['epic', 'dark'] }, hold('trombones', { rise: [0.04, 0.15, 0.6], release: 0.35, swells: 0.6 })),
  tuba: tone({ family: 'brass', range: [26, 55], parts: ['bass', 'stab'], mood: ['warm', 'epic'] }, hold('tuba', { rise: [0.04, 0.08, 0.13], release: 0.2 })),
  warHorn: tone({ family: 'brass', range: [36, 62], parts: ['stab', 'melody', 'texture'], mood: ['epic', 'wild', 'dark'] }, hold('warHorn', { rise: [0.06, 0.05, 0.15], release: 0.3, swells: 0.6, bright: 0.6 })),
  // Sung.
  choir: tone({ family: 'voice', many: true, range: [48, 81], parts: ['pad', 'counter', 'stab'], mood: ['holy', 'epic'] }, hold('choir', { rise: [0.2, 0.2, 1], settle: 0.5, release: 1.2, swells: 0.7 })),
  singer: tone({ family: 'voice', range: [57, 81], parts: ['melody', 'counter'], mood: ['tender', 'holy', 'eerie'] }, hold('singer', { rise: [0.07, 0.05, 0.2], settle: 0.3, release: 0.35, swells: 0.5, bright: 0.4 })),
  monks: tone({ family: 'voice', many: true, range: [36, 62], parts: ['pad', 'drone', 'melody'], mood: ['holy', 'dark'] }, hold('monks', { rise: [0.25, 0.2, 1.1], settle: 0.5, release: 1.3, swells: 0.4 })),
  lowChoir: tone({ family: 'voice', many: true, range: [36, 62], parts: ['drone', 'pad'], mood: ['holy', 'dark', 'eerie'] }, hold('lowChoir', { rise: [0.6, 0.3, 3], settle: 1.2, sustain: 0.9, release: 2.8, breathes: true, bright: 0.2 })),
  throatSong: tone({ family: 'voice', range: [36, 55], parts: ['drone', 'texture'], mood: ['wild', 'eerie', 'dark'] }, throatSong),
  wraith: tone({ family: 'voice', range: [57, 86], parts: ['texture', 'counter', 'melody'], mood: ['eerie', 'cold'] }, hold('wraith', { rise: [0.1, 0.35, 0.8], sustain: 0.8, release: 0.9, swells: 0.4 })),
  // Air under everything else.
  warmPad: tone({ family: 'pad', many: true, range: [40, 79], parts: ['pad', 'drone'], mood: ['warm', 'tender'] }, hold('warmPad', { rise: [0.3, 0.3, 1.5], settle: 0.8, sustain: 0.82, release: 1.6, bright: 0.4, swells: 0.3 })),
  darkPad: tone({ family: 'pad', many: true, range: [36, 72], parts: ['pad', 'drone'], mood: ['dark', 'eerie'] }, hold('darkPad', { rise: [0.35, 0.25, 1.5], settle: 0.6, release: 1.6, bright: 0.3, breathes: true })),
  drone: tone({ family: 'pad', many: true, range: [28, 55], parts: ['drone', 'bass'], mood: ['dark', 'warm'] }, hold('drone', { rise: [0.2, 0.3, 2.5], settle: 1, sustain: 0.9, release: 2, breathes: true, bright: 0.3 })),
  cluster: tone({ family: 'pad', many: true, range: [55, 84], parts: ['texture', 'pad'], mood: ['eerie', 'cold'] }, hold('cluster', { rise: [0.1, 0.5, 3], settle: 0.5, sustain: 0.8, release: 1.5, swells: 0.5 })),
  windDrone: tone({ family: 'air', range: [45, 76], parts: ['drone', 'texture'], mood: ['cold', 'eerie'] }, windDrone),
  hollowWind: tone({ family: 'air', range: [40, 67], parts: ['drone', 'texture'], mood: ['eerie', 'dark', 'cold'] }, hollowWind),
  // Skins.
  taiko: drum('skin', ['epic', 'wild'], hit({ sound: 'taiko' }), true),
  ritualDrum: drum('skin', ['dark', 'epic', 'wild'], hit({ sound: 'ritualDrum' }), true),
  bassDrum: drum('skin', ['epic', 'dark'], hit({ sound: 'bassDrum' }), true),
  lowTom: drum('skin', ['dark', 'wild'], hit({ sound: 'lowTom' })),
  snare: drum('skin', ['epic', 'bright'], hit({ sound: 'snare' }), true),
  frameDrum: drum('skin', ['folk', 'warm'], hit({ sound: 'frameDum', bright: 'frameTek' })),
  bodhran: drum('skin', ['folk', 'festive', 'wild'], hit({ sound: 'bodhranLow', soft: 'bodhranHigh' }), true),
  darbuka: drum('skin', ['festive', 'wild', 'folk'], hit({ sound: 'doum', soft: 'tek' })),
  timpani: tuned('skin', [36, 57], ['epic', 'dark'], hit({ sound: 'timpani' }), true),
  heartbeat: drum('skin', ['dark', 'eerie'], hit({ sound: 'heartbeat' })),
  stomp: drum('skin', ['festive', 'warm', 'folk'], hit({ sound: 'stomp' })),
  // Wood, clay and hands.
  logDrum: tuned('wood', [41, 67], ['warm', 'wild'], hit({ sound: 'logDrum' })),
  udu: drum('wood', ['warm', 'eerie'], hit({ sound: 'uduBloop', bright: 'uduTap' })),
  woodblock: drum('wood', ['bright', 'folk'], hit({ sound: 'woodblock' })),
  bones: drum('wood', ['dark', 'eerie', 'folk'], hit({ sound: 'bones' })),
  clap: drum('wood', ['festive', 'folk'], hit({ sound: 'clap' })),
  shaker: drum('wood', ['warm', 'folk'], hit({ sound: 'shaker' })),
  // Metal.
  tambourine: drum('metal', ['festive', 'folk', 'bright'], hit({ sound: 'tambourine' })),
  sleighBells: drum('metal', ['cold', 'festive', 'bright'], hit({ sound: 'sleighBells' })),
  zills: drum('metal', ['festive', 'bright'], hit({ sound: 'zills' })),
  triangle: drum('metal', ['bright', 'holy'], hit({ sound: 'triangleShut', bright: 'triangleOpen' })),
  chains: drum('metal', ['dark', 'cold'], hit({ sound: 'chains' })),
  anvil: drum('metal', ['epic', 'wild'], hit({ sound: 'anvil' })),
  cymbal: drum('metal', ['epic', 'bright'], hit({ sound: 'cymbal' }), true),
  // Moments.
  gong: fx(['epic', 'dark', 'holy'], hit({ sound: 'gong', fixed: true })),
  swell: fx(['epic', 'bright'], roll()),
  crash: fx(['epic', 'bright'], hit({ sound: 'crash', fixed: true })),
  bellTree: fx(['bright', 'holy'], hit({ sound: 'bellTree', fixed: true })),
  scrape: fx(['eerie', 'cold'], scrape),
  whisper: fx(['eerie', 'dark'], whisper),
  drip: fx(['cold', 'eerie'], drip),
  rise: fx(['eerie', 'epic'], rise),
} satisfies Record<string, Instrument>;

export type InstrumentId = keyof typeof INSTRUMENTS;
