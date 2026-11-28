# Co-op networking (src/net, src/clock)

**Purpose:** host-authoritative P2P over PeerJS. Solo = a host with no guests. Net moves plain data; it knows no rules.
**Never:** put rules in net; send non-plain objects; rename released ids (saves and messages store them).

- Join: host sends a compressed save, then 10 Hz entity snapshots (within 220 m of that friend plus all travellers) and events.
- **World state rides in the snapshot.** `EntitySnapshot.world` carries the world's own state at the same tick: what is alight,
  soaked, warm, changing by itself and worn (`WorldSnapshot`, built by `worldFor`, taken by `applyWorld`). It goes whole rather
  than as a delta, because these sets are sparse and a set that arrives whole cannot drift. Measured marginal cost: **34 B** on a
  ~2.9 KB snapshot with nothing going on (1.2%), **4,164 B** on a 1,600-tile fire (61.3 KiB/s at 10 Hz). Building it costs
  **0.007 ms** with 1,600 tiles alight.
- Two roads per friend: reliable/ordered (join, presses, events, shared record) and unreliable `fast` (movement, snapshots).
  The fast road is PeerJS `raw` carrying `packFast` (JSON + deflate): PeerJS's own packer cost ~5 ms per snapshot per friend.
- Prediction: `net/prediction.ts` + `Simulation.predict` run the host's own rules on the guest; replay unanswered inputs by `seq`.
- Host input queue (`sim/inputQueue.ts` InputQueues): one input per tick; a tick with none holds the newest keys and stands in
  for the late input (numbered as it, so only its presses count when it lands), for up to 3 ticks. So the host moves a friend
  exactly one step per input and prediction matches (coopSmoke: uneven arrival).
- Messages and validation: `net/messages.ts` (every incoming message is validated). Transport: `net/net.ts`.
- Clock: `clock/ticker.ts` steps the sim in a hidden tab; `requestAnimationFrame` only draws.
- Presence: guests `ping` every 2 s; silent ones let go after `rules.coop.timeout`. Characters wait in `state.absent` and
  return by `aetherfell2.friendId`.
- Shared record (journal, quests, places, feelings) goes out as a `shared` message on change.
- Realms: the party travels together; host sends `realmChanged`, guests `followRealm`.
- Self-hosted signalling: `?peer=host:port`.

## Add / change
New message = type in `types/net.ts` + validator in `messages.ts` + handler in `net.ts`. New synced state belongs in `SimState`.

## Checks
`scripts/coopSmoke.ts` (every mechanic that touches state should hold for a guest too).
