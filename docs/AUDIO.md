# Audio (src/audio): all sound is made at runtime

**Purpose:** react to sim events and state with WebAudio. No sample files. Never writes sim state.
**Never:** hard-code a sound per creature/spell id. Sounds derive from traits (material sound class, body, brain, effects).

- `engine.ts`: oscillator + filtered noise + envelope, through the room's echo and a limiter. Output asks for a 40 ms
  buffer (`OUTPUT.latency`, in seconds: on Windows the named `balanced` is only 10 ms) so a loaded machine doesn't starve it; steered filters and vibratos use `kRate.ts` (automation
  once per 128-sample block, not per sample). `engine.now` is the clock plus one output buffer
  (`OUTPUT.lead`), so a sound started while the browser renders ahead still plays its attack from silence.
  All sound is mixed on one browser thread: past its time it crackles and drops out. `tend()` reads Chrome's `playbackStats` and lets fewer sources in while the output runs dry (`STRAIN`).
  A sound (`track`) and a music note (`Synth.note`) take their nodes out of the graph when they end; never leave that to the browser's clean-up. `gameAudio.ts` `GameAudio`: listens to
  events (music hookup; `bodySounds.ts` + `worldSounds.ts` play each event's effect; `craftSounds.ts` = airship hum, `hullSounds.ts` = boats, `surfSounds.ts` = waves breaking,
  rigging wind, propeller chop and creaks by speed, gusts and rope thrums aboard, hull bumps on a sudden stop, anchor chain
  rattle while it winds in and a clank when stowed, lever notches, `station`/`call`/`answer` events). Aboard, signal `voyage` picks the
  `voyage` style (the world theme, easy and warm). `ambience.ts`: the ambient bed + one-shots from `ambientSounds.ts` (data:
  each sound is `where: 'sky'|'deep'`, day/night, needs trees/water/wind/dry…). Sky sounds, wind, rain and thunder only play
  in a realm with `sky`; wind, gusts and leaves fade, and sky one-shots stop, as the room's `enclosed` rises (a roof, a barrow's
  hallway), so walking below is never heard as a switch. The deep has cave air, drips, rumbles, moans.
  Levels are set so each one-shot stands a few dB above the bed it plays over (a narrow `q` filter thins noise a lot, so
  narrow-band sounds need a higher `level`).
  The beds are steered 10 times a second (`STEER`); gusts come one by one at uneven gaps, each with its own length and
  strength, and the leaves stir harder as one passes. Nearby fire (bed and crackles) leans toward the side the burning is on
  (`STEER.firePan`), less as it surrounds you; a downpour (`STEER.rain`) stays under your own steps and nearby voices. Under a roof the rain's hiss drops and dulls and its drops drum overhead (`STEER.roof`). Under rock it is heard only near a skylight, pouring down its shaft (`STEER.shaft` m from its rim, louder nearer), dulled until you stand under the hole. With your head under water
  (as the view shows it) everything is dulled through `engine.muffle` and the water's rumble closes round you (`STEER.under`).
  Thunder (`worldSounds.ts` `THUNDER`) leans toward the side it struck on: the crack clearly, the roll only a little.
- 3D: `engine.spatial(right, up, ahead, open, prio)` takes one of up to 72 pooled channels (`emitters.ts`), each shared by gains between the 25 still HRTF panners of `speakers.ts` (moving a panner costs ten times a still one, so never move one); when all are
  busy a sound that matters clearly more (loudness x prio, `POOL.worth` times, less as the old one nears its end) takes the least one's, which
  fades out; the channel glides to its new level and tone, so the fade never clicks. Held channels are re-checked 20 times a second (`follow`), so a sound stays where it happened as you turn and walk. A channel stays taken exactly as long as notes are scheduled into it. `GameAudio.at(x, y, maxD, z?, prio?)`
  turns a world point into that frame and asks `soundPaths.ts` `hear()` how it gets to the ear. Blocked: the
  best way out (edges by the blockage, else an A* walk of <=96 1 m cells to the first spot that sees the ear, e.g. the
  door, else a bounce off a traced wall spot) becomes where it is heard from, at the walked distance, duller per detour;
  a second channel plays its lows from the true spot at the level that passes the wall (`SURFACES.through` per half
  metre). Results kept 0.5 s per source/listener cell. Prio: steps 0.5, ambience 0.6,
  hits/deaths 1.3, voices 1.4-1.5. One-shot source budget (`VOICES`): past 280
  only sounds that matter begin, past 480 none; it is asked once, when a sound takes its channel, and every part of a sound let in plays (asked part by part, a
  crowd's doors lost latches and its talk lost syllables).
  Console `gameMusic.sounds()` (`late` = times the output ran dry).
- Traced room sound (`acoustics.ts`): 48 rays from the head over a sphere, 120 a second round-robin (all at once after a
  jump), each bouncing 3 times off ground and 3D cells; each surface soaks lows/highs by its material's sound class
  (`SURFACES` data, + `clutter`). Rays that get out = open air (below the world, far rock). Gives enclosure, mean free
  path, echo time per band (Eyring) and early reflections (bounce points that see the ear; one per direction, >=1.5 ms
  apart, energy capped). `echoNet.ts` (used by `room.ts` and the music's hall and cave, `mixer.ts` `HALLS`; no long convolvers): diffuser + 8-line feedback delay network whose per-line loss and high shelf follow
  the traced echo times, gliding (no pops), + 8 early taps. Music keeps its own fixed hall and cave. Check: `roomSmoke`.
- `talk()` returns when each part of the line is heard (`SpokenMarks`); `GameAudio.takeSpoken` hands it to the speech
  bubbles so they type in step. A line is voiced whole, a little ahead at a time (`speakLine`); a new one cuts off what that mouth was still saying.
- `sfx/`: `materials.ts` (strikes: noise thump + inharmonic modes + bouncing debris; steps: heel + roll + `grit` crunches, and `UNDERFOOT` gives grass, peat and ash a feel of their own though they share the `soft` class; a running step lands louder and sharper, a slow one softer (`PACE`, from the walker's speed against its walking speed); doppler swing; `creak()` stick-slip for hinges/lids/strain), `voices.ts` (from body/brain), `spells.ts` (from effects; recipes are data rows in `spellVoices.ts`: per element cast/burst layers + per delivery layers; measured offline, a cast sits near -30 LUFS at the caster and a nova, which blasts right around you, about 6 dB above that),
  `vary.ts` (variation), `wildCalls.ts` (gestures chirp/caw/bark/squeal + `wings()`; gesture table `GESTURES` in voices.ts sets pitch, wave, when it calls, `chatty`, and a measured `cry` trim so hurt/death/attack sounds grow with body size (`CRY`): a boar bellows louder than a hare squeaks). `wingSounds.ts`: anything with `actor.fly` flurries on take-off, flutters on landing, flap-and-glides close by (read from `actor.aloft`). `workSounds.ts`: making strokes in step with `actor.working` and the `crafted` finish (see RPG.md). Rule: no pure chimes/beeps for physical things; build them from noise + material strikes. `speech.ts`: things with `speech.voice` (`VoiceDef` ranges in `content/speech.ts`; each person
  picks fixed values by id) talk through one synth: the text's own syllables (vowel formants, consonant clicks/hisses/hums),
  falling pitch, lilt on stressed words, rising questions; their cries (effort on a swing, hurt, death, battle cry) use
  the same throat. Creatures without speech snarl on a swing (`speak(..., 'attack')`).
- `music/`: `signals.ts` + `signalProbes.ts` (state/events -> 0..1 mood signals), styles as data
  (`styleTypes.ts` incl. meters 2/4..12/8, `stylesDay|Places|Danger.ts`, `styles.ts` collects + picks), `conductor.ts`
  (clock, style changes, tempo glide), `band.ts` (plays layers), `composer.ts`, `theory.ts`, `mixer.ts`,
  `synth.ts` + `instruments.ts` (patch + kind, and the traits composers choose by: `family`, `range`, `parts`, `mood`, `many`, `strum`),
  `voices.ts` (the three ways to play a rendered sound: `hit`, `pluck`, `hold`), `patchesLive.ts` (the few made as they sound: wind, scrape, whisper, throat singer's whistle).
- Rendered sounds (`soundBank.ts`, `soundRender.ts`): every voice but the live ones is a sound made ahead, soft and loud,
  evened to one loudness (`evenGain`) and replayed by one buffer source. A worker core makes it (`JOBS.sound`, asked through
  `soundWork`; with no worker the bank makes short ones between frames); until it arrives a note borrows a neighbouring pitch or
  waits a moment (`LATE` in synth.ts) and else is let go. `SoundBank` holds 28 MB, longest unheard out first; a repeated note takes another
  take or the next pitch's sound, so no two are copies. `bank.prepare()` asks ahead. Check: `ensembleSmoke`.
  - Plucked and struck (`models.ts` `MODELS`): Karplus-Strong strings swinging in two planes, pluck position, double courses,
    wooden body; bars, bells and tines as struck modes. New one = a row + a `pluck(...)` line in instruments.ts.
  - Held (`tones.ts` data, `toneRender.ts`): bow, reed, lips, pipe or throat through a body, players with their own detune, drift and
    late vibrato, breath or bow noise, an onset and a crossfaded loop. `hold(...)` says how it speaks and lets go; long notes fade from the soft sound to the loud.
    Keep the renderers' numbers plain (no 32-bit values in closures) or V8 deoptimises them.
  - Drums (`drums.ts` data, `drumRender.ts`): skin modes with sag, beater contact, wires, sheet metal, small collisions, several takes each.
- Players' touches (`articulation.ts`): slides, graces, joined notes, bites, breaths, swells and falls as habits per family (`TOUCH`, `OWN`);
  `articulate()` picks from a note's `Place` in its line, and voices.ts plays it. No tunes in it.
- Harmony (`harmony.ts` writes, `harmonyData.ts` data): a section is phrases of 4/8/16 bars, each a body (the style's
  written progression, or a walk on `MOVES` per mode family) and a cadence (`CADENCES`: closed, open = half cadence,
  deceptive); pairs make question and answer. Colour on top: applied dominants (`Chord.of`: the chord takes the target's
  key, so melody and bass sharpen with it via `localSec`), borrowed twins (`Chord.borrow`, `BORROWS`), chromatic mediants,
  inversions so the bass walks (`Chord.inv`), cadential 6/4, suspensions, a second chord from mid-bar (`halfAt`) and
  tonic/dominant pedals (`pedalAt`). `FLAVOUR` per style (`StyleDef.harmony`); tension pulls dominants, dark borrowings
  and pedals, wonder pulls mediants and bright colour (`MOOD_BEND`); key moves between sections are `KEY_MOVES`/`LIFT_MOVES`
  (+ relative major/minor). Check: `harmonySmoke`.
- Time (`time.ts` writes, `timeData.ts` data): the next section keeps its meter, regroups the same length (5 as 3+2 or
  2+3, 7, 9, 6/4 against 12/8) or takes another; a meter change may modulate (`pivot`: the beat keeps its length and the
  tempo jumps, conductor snaps). Bar by bar (`meterAt`, views via `barSec`): cadences stretch (`extend`), half cadences
  press on (`truncate`), the bar before a cadence crosses the beat (`hemiola`), or whole sections alternate meters (`mix`).
  `tempoAt` per bar shapes rubato, ritardando into closing cadences and accelerando through lifts (carried on). Mood:
  danger presses (higher in range, more accel, fewer rits), wonder lingers (`MOOD_TIME`). `TIME` per style
  (`StyleDef.time`). Melody keeps the section's own grid (`Section.span`). Check: `timeSmoke`.
- Melody (`melody.ts` writes motifs, `melodyLine.ts` plays them, `melodyData.ts` data): a motif's rhythm comes from the
  style's cells and its pitches follow a `CONTOURS` shape (mood picks: danger falls, wonder rises) with gap fill after
  leaps. Each four bars take a `FORMS` shape (period, sentence with harmonic sequence and fragmentation, answer, rounded).
  Strong beats sit on chord tones or lean in by appoggiatura and resolve; cadences land on the tonic when closed and the
  2nd/5th when open, prepared by suspensions. `Songbook` remembers a style's themes and brings them back (lifts most).
  The counter's descant (`descant`) moves against the melody and avoids parallel fifths/octaves. Check: `melodySmoke`.
- Orchestration (`orchestra.ts`, `orchestraData.ts`): each section takes a `TEXTURES` entry (full, thin, chorale, rhythmic,
  solo, build where layers join bar by bar, tutti with the melody doubled an octave up by another instrument); danger
  picks rhythm and tutti, wonder chorale. The lead melody, `key` layers and an urgent style's drums are never muted. A long
  `ARC` over 3 to 6 sections lifts and lowers energy (±`depth`) and its high points may double the melody. Check:
  `orchestraSmoke`.
- Vibes (`vibes.ts`, data `vibesData.ts`): over any style, one stretch of music takes a shape: as written, drone, alone,
  hymn, pulse, talk, gather, peak, after, surge, dance, uneasy, wide, march, bare, lull. A `Vibe` row bends the band the place already
  has (who sits out or joins early, energy `curve`, chords, time, tempo, brightness, hall), never its modes, roots or
  tunes, so the place stays itself; `reach` bounds its energy, `vibes` weights what suits it, `under` lends chords to a
  place without any. `Journey` picks by mood signals, what came before and a memory of recent ones; `gather` leans on
  the dominant and holds its cadence back (`suspense`) until `peak` lands it. `urgent` styles only take urgent vibes and
  keep their drums and loudness. New vibe = one row. Check: `vibeSmoke`.
- Casting (`casting.ts`): nobody is sent for by name. A vibe's `calls`, the rogue guest and the twists ask for a role, range and
  character, and `cast` weighs every instrument's traits against the style's `mood` and the moment's (`MOMENT`: signals
  to characters). A layer's `or` names stand-ins: `Company` hands
  such parts on now and then (the moment leans on who) and the player keeps it a while, from their own chair (`mixer.channel` glides over);
  `arrival` picks the hit on a landing. A new instrument is in the running as soon as it has traits. `band.ready` asks for a new player's
  sounds a bar ahead.
- Players (`players.ts`): each line remembers its last note, so articulation.ts knows what is joined, leaned on or
  breathed before.
- Talk (`talk.ts`): how a second voice answers the lead: echo, canon, stretto, trade, descant, shadow.
- Rhythm (`rhythm.ts`, data `rhythmData.ts`): moving parts and one drum may run in cycles that never fit the bar (3, 5, 7,
  tuplets) and lock together before a cadence; riffs, drum turnarounds, fills passed round the drums, runs.
- Voicing (`voicing.ts`): pads open their chords by the vibe's `spread` and move an inner voice through a held chord.
- Themes belong to a place (`placeTheme` from the world seed and the style), never shared between places.
- Note queue (`noteQueue.ts`): the next section is written on an idle frame in the last bar, and a step's notes are
  built over the few frames before they sound (`QUEUE.spend` ms a frame), so a busy downbeat never lands in one frame.
- Signals about you (`signalProbesYou.ts`): home, away, sneaking, still, weary, repose, grief, welcome, unwelcome,
  winter, bloom, foe, heart; they pick vibes and turn `modulators.ts` dials like any other signal.
- Phrasing (`phrasing.ts` data): `FEEL` (per-role lateness, four-bar loudness arch, bass walks into chord changes),
  `DEVELOP` (each section states its motif plainly, later phrases sequence/invert/retrograde/ornament/fragment it).
- Drones (`role: 'drone'`) follow the chords: each chord change may bring one (layer `chance`), on the root or voice-led
  with `voices`, swelling in and fading out. Melody layers with `harmony` sometimes add a third/sixth below.
- Pace: wilderness styles are slow and sparse; `rest` + `silence` (chance a rest is a long stretch of no music, only
  ambience). Towns and fights are fullest. Battle's base is drums + low strings; leads are left to the reactions.
- Grooves (`grooves.ts`): perc layers with `on: 'low'|'hands'` play a pattern per meter (accent/hit/ghost);
  `ghost` adds soft notes on empty eighths. Drums are velocities per step.
- Basslines (`bassLines.ts` data `BASS_FIGURES`): pedal, halves, lilt, walk, descent, tresillo, climb, gallop, drive
  (duple) and sway, waltz, jig, roll (triple); one figure per section by energy (layer `figures` narrows it).
- Levels: rendered sounds arrive even (-24 dB tones, -22 dB drums, K-weighted loudest 400 ms at vel 0.8), so layer `level`s mean
  what they say; `levels.ts` `TRIM_DB` trims the live ones and `seatOf` gives a voice its chair for a layer with no `pan`.
  Each style's `mix.level` sets it in the whole mix: everyday styles sit within a few dB of each other (about -36 to
  -41 LUFS when they play, measured offline), and `battle` is the loudest.
- Sways (`sway.ts`): reactions mostly bend the band already playing instead of adding notes: per-role loudness, octave
  lifts, drum fills, a leaning chord, held/clipped notes, and the whole style's tone (shelf) and level (`mixer.sway`).
  Repeated reactions bend harder (TENSION.bend).
- Reactive layer (all data): `modulators.ts` (each signal nudges tempo/energy/brightness), `cues.ts` (stingers,
  style `enter`/`leave` cues, event cues; `@role` voices = the current style's instrument, `@lead` = one of the style's `leads`, `forms` = alternative takes),
  `reactions.ts` (event -> cue), `cuePlayer.ts` (lands cues on the next step/eighth/beat/bar in key).
- A wonder's heart is heard before it is seen: `heartSounds.ts` beats for the nearest one, in time for everyone (by the tick), and sounds its `toll`. Stepping in and out of its reach and each time its gift works has its own sound (event `heart`); `ringBell` strikes a great bell for whoever needs one.
- Reaction language: non-`stinger` cues use only `REACTION_KIT` (the style's own roles + bells), never drums/noise, so
  they never clash with sfx; events with strong sfx (spells, traps, breakage, thunder) get no reaction. One reaction at
  a time (the next waits its turn on the grid); the band's layer in that role steps aside; each playing is varied
  (form, lead, shift, octave, rhythm, bell swap). Tension (`chaos.ts` `TENSION`): every reaction adds some, from any level it falls
  in a straight line to zero over 3 s, and reactions climb that many scale steps; while it rises, each answer is
  lifted until its average pitch is above the last one, so forms/chords/voices can never make a climb step down.
- `chaos.ts` (data): every chance is capped below 1 (`MusicRng.chance`), so any note, layer or reaction can go missing;
  per bar a rogue instrument, a tempo lurch or a short bar may happen.
- `twists.ts` (data `TWISTS` in chaos.ts): each section may get 1-2 arrangement twists (swap an instrument, a guest
  counter voice, octave, strip to the core, half/double time, borrowed mode, haze/shine tone, tempo lurch, key shift); per bar a
  section may turn mid-way (cue `turn`). The core never twists: first melody layer (or first layer), drums, `key: true` layers.
  Stingers pick among `forms` too.
- Mix: sliders are squared (perceptual). Music volume sits after its glue compressor (`mixer.vol`); music trim 0.4 under
  the effects; the master limiter (-8 dB) is a safety net only. Reverb sends settle to exactly 0 (`mixer.settle`) so an unused style rests. Speech and creature voices were raised to sit above music.
- Console: `gameMusic.status()`, `.cue('parry')`.

## Bodies, places and hands
- `strideSounds.ts`: every body but a traveller on foot steps by its own art gait (`ThingDef.tread` hoof/paw/foot), the
  8 nearest singly, hooves beyond them as one drum; wheels roll and creak, climbers strain the rope, swimmers stroke.
- `flames.ts` counts standing fires and held torches for `surroundings.ts` (what is round you, twice a second) and the
  music's `warmth`. Ambient rows take `needs` and `below` (0.5 `cold` is freezing). Snow hushes the far (`gameAudio.carry`).
- A city district is heard by its own ambient rows (`wards` on a row, `ambientSounds.ts`) and scored by its `air` (content/districts.ts).
- `selfSounds.ts`: healing, waking, need noises, the wind of a fall. `reachSounds.ts`: a hand put to something (`handled`): sleeve, palm, the thing's own stuff, timed to the reach (`src/handLag.ts` holds back what it brings about). `handSounds.ts`: your own bag, paper and goods, for
  you alone (`UiCallbacks.hands`). A turn in the story carries `moment` on `journal`/`notice` and gets a cue
  (`reactions.ts MOMENTS`); other news is a pen on paper.

- `magicSounds.ts`: a spell at work (flying, lingering, waiting, on a body or blade, gathering) breathes in its elements' `ELEMENT_RUNS` (`sfx/spellRuns.ts`).
  `airSounds.ts`: anything thrown or loosed is heard going by. `at(..., on)` keeps a sound on a moving body.
- `pageSounds.ts`, `mapSounds.ts`: the runebook held open on recent spells or the small map, followed each frame from the view and heard by you alone (`npm run judge recentSpells spell=fire+nova`, `bookMap`, `fullMap`).
- `castSounds.ts`: casting heard, from the event `chant` (not `charge`). Each rune on its beat (`castBeats`): its stuff worked in (`sfx/runeStrikes.ts`: rows per element, form and augment dial, never notes)
  and its word spoken in the caster's voice (`sfx/chant.ts`) bent by the runes' `manner.voice`; the form's word is shouted as it goes. A fizzle cuts it off. Drawing a rune says it once.
- `poseSounds.ts`: a body changing what it does (guard, crouch, bed, saddle, load, cart, kneeling), a scroll being read, `clink` for worn metal per step.
  `sfx/foley.ts` holds the small sounds. `doorSounds.ts`: a door through its whole swing (`secs`, `how`), each with a hinge of its own.
- `thingSounds.ts` + `standingSounds.ts` (data): a thing's `sounds` names what it is heard doing where it stands (a pot boiling, a sign in the wind).
- Nothing is a canned sound. `struck.ts` reads what is hit or trodden from the world as a `Struck`: its stuff, which one it is (a seed of its own),
  how worn, wet, frozen, and how full if it is hollow; `strike`/`step` perform it, each blow landing on another spot. `sfx/timbres.ts` (data) has a row
  only for stuff the ear should know at once, by gear material, material, surface or thing id; the rest drifts from its class by its name.
  New sounds: pass `a.thing(o)`, `a.wall(...)`, `asItem(id)`, never a bare class. `gait.ts`: a walker's own manner, load, iron shoes, bad leg.
  Different stuff should differ more (measured spectrum) than two takes of the same.
- `voices.ts`: a kind's `manner` (how many cries, where they bend, how they waver) comes from its name, so its cry of pain is its own. A swimmer with no `voice` is heard by its jaws and the water (`thrash`).
- Warnings (`warnSounds.ts`): moods, horns, swings and wind-ups. `menace()` makes a threat louder when it is set on you, more so behind you, and lets it win when channels run short. A blow is a breath
  drawn as it is wound up, then the whoosh timed to pass as it lands (`swing`'s `lands`). Voices: `sfx/moodVoices.ts` (any creature, from its own growl and breath); horns: `sfx/horns.ts`; blows on flesh, blades sliding, falls: `sfx/blows.ts`.
- Levels, loudest 400 ms at the ear, measured offline: steps -48 to -55 LUFS, handling and small acts -42 to -50, blows and doors at 3 m -35 to -46,
  a spell in flight at 5 m about -40, its cast about -30. A new sound belongs beside its like.

## Add / change
- New mood: one entry in a styles table (affinity + energy from signals). New instrument: a patch + `INSTRUMENTS` entry.
- New event sound: a cue in `cues.ts` + one rule in `reactions.ts`. New stimulus dial: a line in `modulators.ts`.
- New sound class: add to `SoundClass` and the material data; sfx picks it up.

## Checks
`scripts/foleySmoke.ts` (nothing done in view is silent). `scripts/soundSmoke.ts` (steps, fires, news, healing, bells, through an engine that writes sounds down). `scripts/musicSmoke.ts` (grid, event->cue, tension, dials, names, ambience sky/deep). `scripts/vibeSmoke.ts` (vibes differ in one place, places stay apart, climbs land, fights answer at once); listen in `npm run dev`.
