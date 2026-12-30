// Makes any one sound of the orchestra from its id. Pure: a worker core runs it (jobs/jobKinds.ts), or the bank itself where there is none.
import { DRUMS, type DrumId } from './drums';
import { renderDrum } from './drumRender';
import { type ModelId, renderModel } from './models';
import type { Rendered, SoundAsk } from './soundTypes';
import { TONES, type ToneId } from './tones';
import { renderTone } from './toneRender';

export type SoundId = ToneId | ModelId | DrumId;

export function renderSound(a: SoundAsk): Rendered {
  if (a.id in DRUMS) return renderDrum(a);
  if (a.id in TONES) return renderTone(a.id as ToneId, a.freq, a.loud, a.brief);
  return renderModel(a.id as ModelId, a.freq, a.loud ? 0.85 : 0.3);
}
