// Moments that stop the fight for words: who speaks to whom, why, and how each kind is shown (content/scenes.ts)
import type { Moment } from './events';

export type SceneKind = 'rivalMet' | 'rivalMade' | 'felled' | 'mercy' | 'holdUp' | 'arrest' | 'reckoning';

/** A moment as each traveller near it has it: friends see it and are held too, only `to` answers. */
export interface SceneView {
  kind: SceneKind;
  speaker: number;
  to: number;
  title: string;
  sub: string;
  since: number;
  /** The world stands still for it. */
  still: boolean;
}

export interface SceneDef {
  /** Over the name. */
  head: string;
  /** What the speaker does with their hands (a posture's stance). */
  act: string;
  /** Ticks before another of this kind stops the same traveller (they say it in passing instead). */
  every: number;
  /** How the music marks it. */
  cue: Moment;
}

export interface SceneRules {
  rows: Readonly<Record<SceneKind, SceneDef>>;
  /** A speaker walks up this near (m) before it begins; the talk is over when they are parted by `part`. */
  near: number;
  part: number;
  /** The world stops only with every traveller within `party` m of it, and with friends about for `wait` ticks at most. */
  party: number;
  wait: number;
  /** Ticks after it during which the speaker does not strike yet. */
  grace: number;
  rival: {
    ask: Readonly<Record<'go' | 'mock' | 'halt' | 'leave' | 'fight', string>>;
    yes: Readonly<Record<'go' | 'mock' | 'halt', readonly string[]>>;
    no: readonly string[];
    marks: Readonly<Record<'go' | 'mock', string>>;
    /** Told to stop, they do: this likely, plus so much for each level of charisma past the first and for all their lost health. */
    halt: { base: number; charm: number; hurt: number };
  };
  felled: { ask: Readonly<Record<'buy' | 'defy' | 'leave', string>>; yes: Readonly<Record<'buy' | 'defy', readonly string[]>>; marks: Readonly<Record<'buy' | 'defy', string>> };
  mercy: { plea: readonly string[]; sub: string; ask: Readonly<Record<'spare' | 'leave', string>>; yes: readonly string[] };
  arrest: { sub: string; leave: string };
  holdUp: {
    lines: readonly string[];
    many: string;
    lone: string;
    ask: Readonly<Record<'pay' | 'thing' | 'daunt' | 'empty' | 'leave', string>>;
    yes: Readonly<Record<'pay' | 'thing' | 'daunt' | 'empty', readonly string[]>>;
    /** They were not frightened; you would not pay. */
    laugh: readonly string[];
    fight: readonly string[];
    journal: Readonly<Record<'pay' | 'thing', string>>;
    marks: Readonly<Record<'pay' | 'thing', string>>;
    /** Share of the silver they see you carry; under `least` silver they want a thing. */
    share: number;
    least: number;
    /** Frightened off: this likely in an even fight, plus so much for each level of charisma past the first, and for the odds. */
    daunt: { base: number; charm: number; odds: number };
  };
}
