# Co-op networking (src/net, src/clock)

**Purpose:** host-authoritative P2P over PeerJS. Solo = a host with no guests. Net moves plain data; it knows no rules.
**Never:** put rules in net; send non-plain objects; rename released ids (saves and messages store them).

- Join: host sends a compressed save, then 10 Hz entity snapshots (within 220 m of that friend plus all travellers) and events.
- Two roads per friend: reliable/ordered (join, presses, events, shared record) and unreliable `fast` (movement, snapshots).
  The fast road is PeerJS `raw` carrying `packFast` (JSON + deflate): PeerJS's own packer cost ~5 ms per snapshot per friend.
  A road already holding more than `BACKLOG_MAX` (256 KiB) of unsent data is not handed another snapshot until it drains:
  PeerJS queues past its 8 MiB cap without bound, so a slow link would otherwise bank seconds of stale pictures into pure latency
  creep. Skipping one costs only that moment — the next update is built from what that friend was last sent, so the gap
  loses nothing; and a friend who has asked for a whole picture waits for exactly that.
- Prediction: `net/prediction.ts` + `Simulation.predict` run the host's own rules on the guest; replay unanswered inputs by `seq`.
- Host input queue (`sim/inputQueue.ts` InputQueues): one input per tick; a tick with none holds the newest keys and stands in
  for the late input (numbered as it, so only its presses count when it lands), for up to 3 ticks. So the host moves a friend
  exactly one step per input and prediction matches (coopSmoke: uneven arrival).
- Messages and validation: `net/messages.ts` (every incoming message is validated). Transport: `net/net.ts`.
- Clock: `clock/ticker.ts` steps the sim in a hidden tab; `requestAnimationFrame` only draws.
- Snapshots are keyframes and deltas (`SnapSender`/`SnapReceiver`, `types/net.ts` `SnapWire`). The host keeps the
  JSON of every entity it last sent each friend, so an update names only the entities that changed, misspends
  nothing on a rock that has not moved, and removes what left reach. A whole picture goes out on the first update,
  every 30 updates (~3 s), and on request. Measured on a 400-entity world: 7.7 KB keyframe, 1.2–1.3 KB delta, and
  packing a delta costs 0.26 ms against 2.9 ms for a keyframe.
- A guest that cannot build a delta on what it holds (a lost packet, a gap) reads it as `lost`: it drops the
  picture, asks the host for a whole one (at most once a second) and carries on. An older update that arrives late
  is `stale` and ignored, so the world never jumps back. A snapshot stream that goes quiet for 2 s while the sure
  road still looks fine gets the same ask, rather than waiting on PeerJS.
- Joining (`net.ts` dial): the menu stays up until the host's world arrives (nothing earlier is applied); the corner says how it
  goes, in plain words (`peerSetup.ts` netProblem), and gives up after `rules.coop.joinWait`. A guest that was playing
  rejoins by itself up to `rules.coop.retries` times, waiting exponentially (1 s doubling to a 16 s cap, ±25% jitter) so a
  bad window is outlasted rather than burnt through; `fail` tries `RTCPeerConnection.restartIce` first (see below). The
  host reconnects to the meeting server when it drops.
- ICE restart: attempted on a live link before redialling, but this PeerJS (1.5.5) negotiates SDP once and has no
  renegotiation path, so the restart cannot complete — the real recovery is the clean new `Peer` in `dial`.
- Presence: guests `ping` every 2 s; silent ones let go after `rules.coop.timeout` (+ `loadGrace` just after joining). Characters wait in `state.absent` and
  return by `aetherfell2.friendId`. The other way round, a guest that hears nothing from its host for 6 s
  (`HOST_SILENT_MS`) rejoins by itself rather than waiting for `conn.on('close')` — PeerJS only closes on a real ICE
  failure, so a dead fast road can leave a guest frozen in silence.
- Shared record (journal, quests, places, feelings) goes out as a `shared` message on change.
- Realms: the party travels together; host sends `realmChanged`, guests `followRealm`.
- Self-hosted signalling: `?peer=host:port`.

## Reusable pieces
The parts of co-op that are not co-op go in `src/util/`, so a lobby, a matchmaker or a third peer gets the same behaviour
instead of a copy of it:

- `util/backoff.ts` — `backoffDelay(tries, opts)` for one wait and `Backoff(attempts)` for a whole retry budget. Defaults
  are the ones used here (1 s doubling to 16 s, ±25% jitter); a caller passes its own base, cap and random source.
- `util/staleness.ts` — `Staleness(limitMs)` with `touch`/`stale`/`fresh`/`age`. A host watching a friend and a guest
  watching its host measure silence through the same class, so neither can disagree about what "quiet" means.

## Add / change
New message = type in `types/net.ts` + validator in `messages.ts` + handler in `net.ts`. New synced state belongs in `SimState`.

## Checks
`scripts/coopSmoke.ts` (every mechanic that touches state should hold for a guest too).
`scripts/netcodeSmoke.ts` (the retry budget, the silence measure, and keyframes/deltas rebuilding exactly the host's picture).
