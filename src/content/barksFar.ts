// What people say of the far countries: on coming into one, about their days there, and to anyone going home (content/countries.ts)
import type { BarkSet } from '../types';

/** `enter.<country>` crossing into it, `enter.home` into the country they come from, `leave` back on plain land; `land.<country>` idle there, in place of talk of the season. */
export const FAR_TALK: BarkSet = {
  'enter.mountains': ['Gods, that wind has teeth.', 'Look at the size of them. All that snow.', 'We should have brought more bread.', 'Good hides up here, they say. Bring silver.', 'Keep moving. Standing still is how you freeze.'],
  'enter.desert': ['There is no shade. Anywhere.', 'Sand in my boots already.', 'Somewhere under all this is the best ore in the world.', 'I hope you packed food. They will not have much.', 'We stay together after dark. You hear me?'],
  'enter.home': ['Home! I would know that air anywhere.', 'My people live out here, you know.', 'Let me do the talking. They know me.', 'Now you will see how sensible people live.'],
  leave: ['Good plain grass. I could kiss it.', 'Well, we are out the other side of that.', 'I will be telling that one for years.', 'Ordinary weather. How I missed you.'],
  'land.mountains': ['The herd is moving again. Hides will be good.', 'I would trade ten pelts for one honest steel knife.', 'No bread till somebody hauls it up here.', 'Heard wolves across the snow last night.', 'My father mended this axe. So did his father. You cannot get metal up here.'],
  'land.desert': ['Another load of red ore. My back knows it.', 'Best steel in the world, and I would trade it for a decent coat.', 'We ate the last good bread days ago.', 'The jackals were close last night.', 'Any cart with food on it is sold before it stops.'],
};
