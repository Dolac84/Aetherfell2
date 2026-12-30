// How answers are laid out in the talk window: which group each kind of answer belongs to, the groups' order and headings
import type { DialogueOption } from '../types';

type Action = DialogueOption['action'];

/** Top to bottom: what waits on you first, small talk next, the long lists last. `out` ends or steps back and is set apart. */
const HEADINGS = {
  matters: 'Between you',
  work: 'Work',
  talk: 'Ask',
  places: 'Places',
  people: 'People',
  opinions: 'Think of...',
  company: 'On the road',
  goods: 'Trade and craft',
  out: '',
} as const;

export type TalkGroupId = keyof typeof HEADINGS;

/** A new kind of answer will not compile until it has its group here. */
const GROUP_OF: Record<Action, TalkGroupId> = {
  reckon: 'matters', word: 'matters', score: 'matters', scene: 'matters', captive: 'matters', handOver: 'matters', thank: 'matters', payFine: 'matters', leave: 'matters', filched: 'matters', payFor: 'matters', pointOut: 'matters',
  accept: 'matters', decline: 'matters', cover: 'matters', letThrough: 'matters', keepsake: 'matters',
  turnIn: 'work', quest: 'work', fund: 'work', join: 'work',
  where: 'talk', wayUp: 'talk', about: 'talk', rumour: 'talk', self: 'talk', need: 'talk', me: 'talk',
  place: 'places', goTo: 'places', farther: 'places',
  person: 'people',
  opinion: 'opinions',
  hire: 'company', dismiss: 'company', gear: 'company', wait: 'company', come: 'company', passage: 'company', leadOut: 'company',
  trade: 'goods', gifts: 'goods', give: 'goods', mend: 'goods', tend: 'goods', tendOther: 'goods', teach: 'goods', hint: 'goods', order: 'goods', rent: 'goods', round: 'goods', song: 'goods',
  back: 'out', farewell: 'out',
};

export interface TalkGroup {
  id: TalkGroupId;
  heading: string;
  /** Places in the talk's own list of options. */
  at: number[];
}

/** The groups that have an answer now, in the order they are shown; within a group answers keep the order they were given in. */
export function talkGroups(options: readonly DialogueOption[]): TalkGroup[] {
  return (Object.keys(HEADINGS) as TalkGroupId[])
    .map((id) => ({ id, heading: HEADINGS[id], at: options.flatMap((o, i) => (GROUP_OF[o.action] === id ? [i] : [])) }))
    .filter((g) => g.at.length > 0);
}
