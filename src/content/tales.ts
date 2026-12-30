// Whose this was: how lost pieces of gear come to be, the name on them, and what those who knew the owner say when they see one
import type { Content, ItemId, Tale, TaleRules } from '../types';
import { splitWear, writOf } from '../types';
import { fillText } from './helpers';
import { itemDef } from './itemDefs';

export const TALES: TaleRules = {
  every: 10,
  near: 60,
  see: 8,
  most: 80,
  found: {
    chance: 0.6, per: 22, sites: ['ruin', 'stones', 'watchtower'], reach: 2600, bands: 3500, band: 0.4,
    roll: { region: 'hand', materials: ['iron', 'steel', 'bronze'], qualities: ['common', 'fine'], enchant: 0, wear: [0.6, 0.9] },
  },
  mark: { held: 'Scratched under the grip: {dead}, {town}. A ribbon is tied there.', worn: 'Stitched inside: {dead}, {town}. A ribbon is tied to it.' },
  ribbons: [0xb8323a, 0x3a66b0, 0xd8b03a, 0x4c8c4a, 0x9a4c9c, 0xe4dcc8],
  ways: {
    delved: {
      tells: '{dead} took our {item} and went down into {where}, {dir} of here, {dist}. {kin} Nobody who has looked in since saw a thing. It has the name on it, if you ever come by it.',
      note: '{dead} took it into {where} and never came out.',
    },
    taken: {
      tells: '{dead} met {where} on the road and did not come home. {kin} One of them carries our {item} now. I would know it anywhere, it has the name on it.',
      note: '{where} killed {dead} for it on the road.',
    },
    lost: {
      tells: '{dead} went out with the {item}, {dir} of here, {dist}, and never came back. {kin} I would give a lot to know where it lies.',
      note: '{dead} went out with it and never came home.',
    },
    killed: {
      tells: '{dead} was killed, and the {item} was gone when we came to see. {kin} It has the name on it.',
      note: '{dead} had it the day they were killed.',
    },
  },
  warms: { given: 0.7, sold: 0.12, flaunt: -0.15, killer: -2, robbed: -0.6 },
  price: 1.5,
  knew: [
    'Oh, good d... That {item}. That was {dead}\'s. {kin} Where did you get it?',
    'Mind the st... Wait. Turn round. I tied that ribbon myself. That is {dead}\'s {item}.',
    'I was only going to... {dead}. It says {dead} on it, does it not? {kin}',
    'You there, have you... No. No, that is {dead}\'s. I would know that {item} in the dark.',
  ],
  flaunt: ['Still wearing it, I see. {dead}\'s.', 'I told you whose {item} that is. And you walk past my door with it.', 'Every day I have to look at that ribbon on you.'],
  killer: ['That {item}... {dead} had that the day they died. It was you. IT WAS YOU!', '{dead}\'s {item}. On you. Nobody knew who did it. Now I do. MURDERER!'],
  thief: ['That is our {item}! We took it fair, off a dead one. Give it here!', 'Look, the {item}! {dead} did not get to keep it, and nor will you!'],
  robbed: ['That was home. {dead}\'s {item} was HOME, and you took it again.', 'You would rob the dead? Twice?'],
  folk: ['Where did you get that? That {item} was {dead}\'s. {kin}', 'Let me see that. It is {dead}\'s. I tied the ribbon.'],
  dear: ['It was {dead}\'s, and I cannot pay what you want for it. Keep it dry, will you?'],
  given: ['You... carried it all this way? {dead}\'s own {item}. I do not know what to say to you.', 'Look. Look, it still has the ribbon. Thank you. You do not know what this is to us.', '{kin} And now there is something to hold. Bless you for it.'],
  sold: ['There is your silver. It should not have cost anything. But it is home.', 'Take it, then. I would have paid more, and you knew it.'],
  laid: ['Somebody brought {dead}\'s {item} home and left it with our dead. Go and look.', 'It is by the grave. {dead}\'s {item}, ribbon and all.'],
  ask: { who: 'You look as if you are waiting for someone.', give: 'This was {dead}\'s. It belongs with you. (Give back the {item})', sell: 'I have {dead}\'s {item}. {n} silver and it is yours.', poor: 'I have not got it. You can see I have not.' },
  journal: {
    found: 'Found: {a:item} with a name on it. {dead}, of {town}.',
    given: 'Gave {dead}\'s {item} back to {who} of {town}.',
    sold: 'Sold {dead}\'s {item} back to {who} of {town}.',
    laid: 'Laid {dead}\'s {item} by the graves of {town}.',
    out: '{who} of {town} knew {dead}\'s {item} on you, and what it means. Your deed is out.',
  },
};

/** The number of the tale a piece of gear carries, if it does. */
export const taleNo = (id: ItemId | null | undefined): number | undefined => (id?.startsWith('gear:') ? writOf(id) : undefined);

/** This piece with a tale's number on it. */
export function withTale(id: ItemId, n: number | undefined): ItemId {
  const { base, wear } = splitWear(id);
  return `${base.replace(/#\d+/, '')}${n === undefined ? '' : `#${n}`}${wear === undefined ? '' : `@${wear}`}`;
}

export const taleOf = (tales: readonly Tale[] | undefined, id: ItemId | null | undefined): Tale | undefined => {
  const n = tales?.length ? taleNo(id) : undefined;
  return n === undefined ? undefined : tales?.find((t) => t.id === n);
};

/** The words a tale's lines are filled with. */
export function taleWords(c: Content, t: Tale, as?: Tale['kin'][number]): Record<string, string> {
  return { dead: t.dead, town: t.town, where: t.where ?? 'the wilds', item: c.gear.forms[splitWear(t.item).base.split(':')[1] ?? '']?.name ?? 'blade', kin: as ? c.talk.family.bereft[as] : '' };
}

/** What anyone can read off the piece, and what they have been told of it. */
export function taleLines(c: Content, t: Tale): string[] {
  const w = taleWords(c, t);
  return [fillText(itemDef(c, t.item)?.armour ? c.tales.mark.worn : c.tales.mark.held, w), ...(t.told ? [fillText(c.tales.ways[t.how]?.note ?? '', w)] : [])];
}
