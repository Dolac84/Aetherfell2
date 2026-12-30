// How people sound and what they blurt out: a voice as ranges each person picks from, and bark lines keyed by moments
/** A range [low, high]; each person gets one fixed value in it (picked from their entity id). */
export type VoiceSpan = readonly [number, number];

/**
 * A speaking voice (people, goblins, anything that talks). One synth (audio/sfx/speech.ts) reads it: the words of a
 * line become syllables of vowels and consonants, sung at this pitch and pace with this tone.
 */
export interface VoiceDef {
  /** Speaking pitch in Hz (90 a deep man, 220 a high voice). */
  pitch: VoiceSpan;
  /** Syllables a second. */
  pace: VoiceSpan;
  /** How much the pitch wanders over a sentence: 0 flat and dull, 1 sing-song. */
  lilt: VoiceSpan;
  /** Breath in the voice, 0..1 (a whisper at 1). */
  breath: VoiceSpan;
  /** Rasp and gravel, 0..1. */
  rasp: VoiceSpan;
  /** Size of the throat and mouth: 1 an average adult; bigger is darker and hollower, smaller is brighter. */
  throat: VoiceSpan;
  /** Talking through the nose, 0..1. */
  nasal?: VoiceSpan;
}

/** A thing that talks: its voice, and the set of bark lines (`Content.barks`) it reacts with, if any. */
export interface SpeechDef {
  voice: VoiceDef;
  barks?: string;
}

/**
 * Bark lines of one kind of speaker, by moment. A moment is an event word ('hurt', 'kill', 'fire', 'rain', 'loot',
 * 'greet', 'hired', 'dismissed', 'allyDied', 'deathNear', 'thunder', 'fallingStar', 'magic', 'throw', 'lowHealth', 'idle', 'idleNight', 'season.<season>', 'before.<the next season>'),
 * 'do.<behaviour>' when the brain picks that behaviour (do.flee, do.hunt, do.follow...), 'go.<place word>' when a
 * routine sends them somewhere (go.home, go.square, go.tavern, go.work for any other) or 'status.<id>' when a status
 * takes hold. A moment may have variants: `<moment>.friend` / `.foe` by how the speaker feels about {who}, else
 * `.bold` / `.timid` by its temper (timid = it likes to panic); missing variants fall back to the moment's own lines.
 * In conversation (content/barksChat.ts) a line may end in `|cue`, and `<moment>><cue>` lines answer it.
 * News moments: `tell.<deed>` (with {doer}, {whom}, {place}) and `heard` (with {who} = the doer). Lines may say {name} (their own), {foe} (what they fight), {place} (where they go) and {who} (the one they react to).
 */
export type BarkSet = Readonly<Record<string, readonly string[]>>;

/** How often each moment is spoken: chance 0..1 it is said when it happens (default `BarkRules.chance`). */
export interface BarkRules {
  /** Seconds a speaker stays quiet after a bark. */
  quiet: number;
  /** Only speakers within this many metres of a traveller bark (nobody else would hear). */
  heard: number;
  /** Reactions to something seen (a death, a fire, loot) reach this far. */
  sees: number;
  /** Ticks before someone speaks up again about what unsettles them on a traveller (a blade out, bleeding: `rules.senses.alarm`). */
  alarm: number;
  chance: number;
  /** Feeling for {who} above which a moment's `.friend` lines are said; below minus it, its `.foe` lines. */
  friend: number;
  /** Deeds people remember and pass on (sim/social/news.ts). */
  news: NewsRules;
  /** A need at least this pressing, and a like at least `keen` times its kind's usual, colour what they say (`<moment>.<need>`, `<moment>.<like>`), `personal` of the time. */
  pressing: number;
  keen: number;
  personal: number;
  /** Chance per moment where it differs from `chance`. */
  odds: Readonly<Record<string, number>>;
  /** Seconds a line said aloud is passed over for another of the same moment (so a crowd does not echo itself). */
  again: number;
  /** A crowd takes turns: within `within` m of a speaker at most `lines` lines are voiced per `secs`; past that calm moments
   * (those starting with a `calm` word) and new conversations keep quiet (they still talk, unheard). */
  airtime: { secs: number; lines: number; within: number; calm: readonly string[] };
}

/** News: deeds people see or are told about, kept a while and passed on when they meet. */
export interface NewsRules {
  /** Pieces of news each person keeps (the oldest are forgotten). */
  keep: number;
  /** A deed happened at the nearest named place within this many metres, else at `wilds`. */
  placeReach: number;
  wilds: string;
  /** Deeds worth telling: how far hearing one sways the listener about the doer, times how they feel about the one it was done to. */
  deeds: Readonly<Record<string, number>>;
}
