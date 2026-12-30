# Co-op networking (src/net, src/clock)

**Purpose:** host-authoritative P2P over PeerJS. Solo = a host with no guests. Net moves plain data; it knows no rules.
**Split party:** each realm can be run by a player in it (`docs/AUTHORITY.md`).
**Never:** put rules in net; send non-plain objects; rename released ids (saves and messages store them).

- Join: host sends a compressed save, then 10 Hz updates (things within `FEED.radius` m of that friend plus all travellers) and events.
- Updates carry only changes (`net/feed.ts`, `wire.ts`, `guestFeed.ts`): each builds on the newest update the friend acked (`ack` on its
  inputs and pings) or one sent by the sure road, so a lost one costs nothing. New things go whole, changed ones as changed fields
  (object fields one level deep), `gone` for things out of reach. `ThingBook` records things once per update for all friends (cost follows
  what is round the friends, never the world): near ones every update, far ones when they moved and every `FEED.recheck` updates.
  Each update spends at most `FEED.budget`, nearest first (a city fills in over a second or two); the first, an oversized one, or one after
  `FEED.ahead` unanswered goes by the sure road. The guest keeps its copy of things the host did not change.
  A creature's working notes (`ai.think`, `stuck`, `held`, its path…; `BRAIN_NOTES` in `wire.ts`) stay on the host: only its
  brain reads them, and they change most ticks (12% of a walking friend's updates).
- Two roads per friend on one PeerJS link: reliable/ordered (join, presses, events, shared record) and `fast` (movement, snapshots).
  The fast road (`peerSetup.ts` openFast) is a negotiated RTCDataChannel with `maxRetransmits: 0` on the sure link's own
  connection. PeerJS's `reliable: false` still resends forever, so old snapshots used to pile up into growing delay.
  Messages are `packFast` (JSON + deflate). Backpressure: a friend's update is skipped while the road it needs has > `BACKLOG` waiting.
- Every input goes by the fast road with the 3 before it (`earlier`), presses by the sure one too; the host queue plays each `seq` once.
- Guest foresight (`sim/foresight.ts` foresee, one tick; `net/prediction.ts` GuestView, the bookkeeping) runs the host's own systems on
  us, our hands (doors, picking up, lifting, throwing, gear, eating, spells), what we threw or cast, the craft we are on with all aboard,
  and the creatures within `NEAR` m. An update is the truth of a few inputs ago; the unanswered inputs are played again on top, presses
  included. So a near foe stands where the host will have it when our keys arrive: blows and guards meet what is seen. Presses in
  `HOSTS_OWN` (talk, trade, crafting, building, rest, ways) wait for the host; so do deaths, loot and the law.
  - A new press or system of the hands: run it in `foresee` too (split it out as `useThings`, `handsOfPlayer` are) and name its events in
    `rules.coop.hands`; the host's copy is dropped when it matches (`feltKey`). `rules.coop.foresee`: our body's own kinds, always dropped.
  - Things foresight touched are `stirred`: the next update makes them afresh. What it spawns has a number below 0 until the host's comes.
  - Doors change the ground, which updates do not carry: `net/foreseenDoors.ts` keeps ours until the host's word, or puts it back.
  - Corrections never jolt: a thing goes on from where it was drawn and the difference fades (`Glide`), only for the eye: `present` adds it,
    `settle` takes it off before the rules run.
- Everything else (`net/timeline.ts`): kept updates are played back about `rules.coop.behind` ticks (+ measured wobble) behind the
  host's clock, the picture running a little faster or slower to its place, never in leaps; others' events wait for that moment.
- A guest's own ground: `sim/guestGround.ts` builds chunks round and ahead of it each tick by the host's budget (`loadAhead`).
  The host already loads and simulates round every player alike (Watchers, loadAhead, places), however far apart.
- Host input queue (`sim/inputQueue.ts` InputQueues): one input per tick; a tick with none holds the newest keys and stands in
  for the late input (numbered as it, so only its presses count when it lands), for up to 3 ticks. So the host moves a friend
  exactly one step per input and prediction matches (coopSmoke: uneven arrival). Inputs piled up by a hitch of the host's are folded away within a second, or every key would stay late.
- Messages and validation: `net/messages.ts` checks what friends send, `net/hostChecks.ts` what the host sends (to the fields the guest's
  world and drawing rely on); a message that still breaks on arrival is dropped with a console warning. Transport: `net/net.ts` (host), `hostPost.ts` (what the host sends each tick), `hostDoor.ts` (split-party door), `net/guest.ts` (a guest's link).
- Links (`net/roads.ts`): host and guest only see a `Station` (found by its id on the meeting server) and `Road`s (the sure road and the
  fast one on the same link). PeerJS gives them in the game; `scripts/netKit.ts` MemoryNet gives them in memory for the checks (delay,
  a lossy or missing fast road, pairs that cannot reach each other, bytes counted each way), packed by PeerJS's own packer.
  Every road's `send` goes through `sendable`: PeerJS turns an unset field into null, which the validators refuse (it kept every friend out). `src/mainCoop.ts` CoopPlay is the co-op
  half of main.ts (our player, one tick as host or guest, the guest's frame), so the checks run whole sessions through the game's own code.
  `scripts/coopKit.ts` runs them on one test clock (50 ms a tick): `performance.now`, the game's timers and its off-thread squeezing
  (`scripts/fflateKit.ts`) all move with it, so a check plays out the same on any machine; only ms budgets use the real clock (`machineKit`).
- Clock: `clock/ticker.ts` steps the sim in a hidden tab; `requestAnimationFrame` only draws.
- Same build only: `hello` and `welcome` carry `net/build.ts` BUILD (`buildPlay.mjs` writes in a hash of the code); the host answers another
  with `refuse` and the guest stops with the reason in plain words (no rejoining). Dev servers and checks match anything.
- Joining (`net.ts` dial): the menu stays up until the host's world arrives (nothing earlier is applied); the corner says how it
  goes, in plain words (`peerSetup.ts` netProblem), and gives up after `rules.coop.joinWait`. A guest that was playing
  rejoins by itself up to `retries` times (waits 1, 2, 4… 16 s), also when the host is silent for `rules.coop.timeout`
  (a guest whose own game stalled measures afresh). A rejoining friend replaces its own silent old link, not a second character. The host reconnects to the meeting server when it drops.
- Presence: guests `ping` every 2 s; silent ones let go after `rules.coop.timeout` (+ `loadGrace` just after joining). Characters wait in `state.absent` and
  return by `no-grave-but-the-road.friendId`.
- Shared record (journal, quests, places, feelings) goes out as a `shared` message on change; a runner's quest news carries jobs let go (`gone`) and what was set on one (`set`) too.
- Realms: the party travels together; host sends `realmChanged`, guests `followRealm`.
- Self-hosted signalling: `?peer=host:port`.
- A split party (docs/AUTHORITY.md, `src/party/`): the code is always the door. A friend whose realm another friend runs is
  told `go` with that realm's station; one that cannot reach it says so on a second hello (`cannot`) and the host carries its
  link. Messages between the save host and a runner travel as `party` on the sure road.
- The host's code is kept in its save: opened again after a reload, the same code lets its friends back in.

## Add / change
New message = type in `types/net.ts` + validator in `messages.ts` + handler in `net.ts`. New synced state belongs in `SimState`.

## Checks
`scripts/coopFeelSmoke.ts` (how it feels on a real-life line, frame by frame: hands at once, no jolts, blows as seen; `feelKit.ts` measures it), `scripts/coopSmoke.ts`, `scripts/netSmoke.ts` (lossy road, early updates, ship deck), `scripts/crowdSmoke.ts` (friends in a megacity and far apart: update size and host time capped, the friend's copy exact, lossy line, walking in), `scripts/sessionSmoke.ts` (a host and two friends over MemoryNet: join, walk apart, agree; a host's change reaches all; a friend leaves; a lossy or missing fast road; a wrong code; host ms per tick and each friend's KB/s held to a budget), `scripts/splitSmoke.ts` (a friend runs the underworld for the save host: party link, door and relay, shared record both ways, copies and a restart from one; runner ms, desk ms and party KB/s held to a budget), `scripts/travelSmoke.ts` (split travel), `scripts/failSmoke.ts` (a runner vanishing, the save host reloading) (every mechanic that touches state should hold for a guest too).
- `ThingDef.unshared` things (seeps) are never sent to friends (feed or join): only the realm's runner keeps them; friends get their events.
- A new input press goes in `PRESSES` (`types/input.ts`), or folding ticks for a late friend loses or repeats it.
- While the party is split over realms, rest runs fast only once everyone in every realm lies down (`party/partyRest.ts`): each game says who is up and how many fast steps it ran (`rest` / `nap`), none runs more than `LEAD` ahead of the slowest, and a runner's clock is never set back a little. The sleepers are told who the night waits for.
