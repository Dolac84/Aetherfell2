// Bark lines of those with business under the land, over the common folk's and raiders' own, by moment (see BarkSet in types/defs/speech.ts)
import type { BarkSet } from '../types';

export const DELVER_TALK: BarkSet = {
  'trail.lost': ['Hold on. This is wrong. This is not the way we came.', 'Where is the mark? There was a mark here!', 'That arrow is lying. I set it myself and it did not point there.'],
  'trail.found': ['There! That is ours! That is the right way round!', 'Up, everybody, up! I know where we are!'],
  'trail.call': ['Hello? Is anybody there?', 'Down here! We are down here!', 'Three and three. Keep knocking.', 'Save the oil. One lamp at a time.', 'Somebody will hear. Somebody always hears.'],
  'trail.led': ['Do not go too fast.', 'Is it far?', 'I will never complain about rain again.', 'Keep that light where I can see it.'],
  'trail.spoiled': ['Hey! That is our way home you are kicking about!', 'Leave our mark alone! Do you want us to die down here?', 'Put that back how it was!'],
  'trail.righted': ['That is it. That is how it stood. Bless you.', 'You put it right? There are decent folk down here after all.'],
  'trail.robbed': ['Get your hands out of our packs!', 'Oi! That beast is ours, and so is what is on it!', 'Thief! We bled for that!'],
  hurt: ['Ow!', 'Ah! That hurt!', 'Stop it!', 'Help! Someone help!', 'What did I do to you?', 'Mercy!', 'I have silver! Take it!', 'Leave me be!', 'Aagh!', 'Not down here. Not like this.'],
  allyDied: ['No! {who}!', 'They killed {who}!', 'Not {who}... not like this.', '{who} is dead! Run!', 'We cannot leave {who} down here...', '{who}! Get up, {who}!'],
  fire: ['Fire! FIRE!', 'It is spreading!', 'Smoke! There is nowhere for it to go!', 'Mind the caps, they burn like lamp oil!', 'Put it out before we choke!'],
  sawHurt: ['Hey! Stop that!', 'Leave off!', 'What is going on?', 'Not down here, you fools!'],
  weather: ['The air is moving. There is a way out somewhere.', 'Hush. Is that the stone settling?'],
  greet: ['Careful with your light, it is all you have.', 'Another one for the dark, are you?', 'Mind the marks, friend.', 'Trade you a story for some oil.', 'If you hear knocking, answer it.'],
  greetNight: ['Night, is it? No telling down here.', 'Careful with your light, it is all you have.', 'Mind the marks, friend.'],
  idle: ['Lamp is burning low.', 'Is that water or footsteps?', 'Three more halls, then home.', 'My gran found a crown down here. So she said.', 'Steady, old plate-back. Steady.', 'Never trust a quiet hall.', 'Do not lean on that. It might lean back.', 'Hm. Somebody was here before us.'],
  idleNight: ['Lamp is burning low.', 'Is that water or footsteps?', 'What I would give for one star.', 'Never trust a quiet hall.'],
  'do.wander': ['Anything over there?', 'Tap the wall. Listen for a hollow.', 'Keep together.'],
  'do.grab': ['That will sell.', 'In the pack with it.', 'Now what were you, before you were dirty?'],
  loot: ['Bring the light here.', 'Is that... it is!', 'In the pack with it.'],
  thunder: ['Was that the roof?'],
};

export const THIEF_TALK: BarkSet = {
  'trail.gone': ['The mark is wrong. They have shaken us.', 'Trail is dead. Back.', 'Somebody has been at the arrows. Clever.'],
  greet: ['Keep walking. You saw nobody.', 'Put that light down.'],
  idle: ['Quiet. Let them do the finding.', 'One mark, then the next. Easy as reading.', 'Cover that lamp.', 'They are loaded, I can hear it.'],
  idleNight: ['Quiet. Let them do the finding.', 'Cover that lamp.'],
};
