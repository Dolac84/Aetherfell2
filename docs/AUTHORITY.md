# One authority per realm (src/sim/shared.ts, src/sim/persistence/realmPack.ts, realmMirror.ts, src/party/)

**Purpose:** a party split between realms (some on the surface, some below) keeps playing everywhere. Each realm with a
player in it is run by one player in it (its **runner**), with the same host code a single host uses today; the **save
host** keeps the save, the shared record, the clock and the map of who runs what.
**Never:** run one realm on two machines (every realm message carries its **turn** number; the save host alone moves it);
let a realm's own rules know where they run (a realm is a world; who runs it is net's business).

## Who owns what
- Save host: the save; the shared record (`SharedRecord`: journal, quests, faction feelings, homes); the clock and
  weather; id blocks (`grantIds`); the realm map (runner + turn per realm). It also runs the realm it stands in.
- Runner: one realm's whole world (ground, cells, things, places, its players), stepping it as a host and feeding its
  players by the per-friend delta updates. It sends the save host the shared record's changes as numbered news
  (`SharedOutbox` → `SharedDesk`: merged once, in order; feelings and kills add up, a found place counts once, what is
  carried stays local, `QUEST_PROGRESS`) and a running copy of the realm now and then.
- New things and quests get ids from the runner's grant, so two realms never make the same id.

## Packing a realm, and the save host's copy
- A new record kept per land goes in the `LAND` list (`persistence/realmPack.ts`), so packs, stashes, mirrors and saves all carry it.
- `packRealm` / `stateFromPack` (`persistence/realmPack.ts`): one realm exactly as it stands, for the next runner at a
  handover. Unlike a save it keeps every thing (no townsfolk let go), the sleeping places as they sleep, which ground is
  loaded and in what order; other realms are not in it. Unpacking regrows untouched ground from the seed (`regen`; a
  runner that already holds the ground can pass one that copies its own).
- `RealmCopyWriter` → `RealmCopy` (`persistence/realmMirror.ts`): the runner sends the save host what changed since the
  last copy: things whose text changed (an awake thing's `age` is sent as at tick 0, so resting things do not count as
  changed), ground and bricks whose change counters moved (bricks the step already wrote for friends are reused,
  `heard`), and the small lists whole when they changed. Copies build on each other in order; a copy out of step is
  answered by asking for a whole one (`restart`). `RealmCopy.pack` gives the very package the runner would have made at
  that tick, with the shared record as the save host holds it: for a new runner when one is lost, and for the save.
- Costs (slow machine, megacity walked through, 4,500-4,900 things): `take` 8-20 ms on the runner's main thread;
  squeezing off it (`squeezeCopy`); 130-230 KB a copy while new city keeps coming into view; the save host reads one
  in 6-12 ms after unsqueezing off its main thread (`openCopy`). A village realm: 3 ms and 15 KB.

## Status
- Step 1 (this file, `sim/shared.ts`, `authoritySmoke`): the shared record joins up exactly over a lossy, repeating line;
  ids never collide. Nothing in play uses it yet.
- Step 2 (`realmPackSmoke`): a packed realm comes back exactly and runs on; the save host's copy matches the realm at
  every copy, mends itself after a lost one, and a realm restarted from it runs. Nothing in play uses it yet.
- Step 3a (`sessionSmoke`): hosts and guests use links through one small interface (`net/roads.ts`), so whole sessions run in
  memory in the checks through the game's own co-op code (`mainCoop.ts`). Play is unchanged.
- Step 3b (`splitSmoke`): the save host can hand a realm to a friend, who runs it and feeds its friends; play still moves
  the whole party (split travel is step 4). Measured in memory: the runner 4-5 ms a tick on average (worst 16 ms), 8-11 KB/s on
  the party link, the save host's desk under 0.1 ms a tick, its copy under 2 s behind and holding every thing; a realm
  restarted from the copy in 0.3 s; a friend relayed through the save host 11 KB/s, and its world agrees with the runner's.
- Step 4 (`travelSmoke`): split travel. A way takes whoever is near it and the rest play on; a realm with nobody of the
  save host's in it is run by one of its friends, and changes hands as the party moves. Measured in memory over six
  crossings with three friends (save in the middle): a crossing settles in 23-64 ticks (1.2-3.2 s, the slowest when a
  runner leaves and the realm goes to the friend still there); the save host 3 ms a tick and a runner 7 ms while split;
  the worst single tick on any game during a crossing 106 ms; a guest walking flat out 25 KB/s on the surface and 59 KB/s
  in the underworld's crowded caves, a runner feeding one guest 82 KB/s up; a crossing's world load at most 149 KB/s.
- Step 5 (`failSmoke`): failures. A runner that vanishes without a word: its realm goes on from the save host's copy with
  a friend still in it, and the runner's character waits there; the runner rejoining by the code plays there again. The save
  host closing and opening again from its save: same code, its friends rejoin, and runners are taken back as they run, so
  what the party did meanwhile reaches the next save. Measured in memory with three friends: a lost runner's realm runs
  again 9-10 s after it vanished (8 s grace, then the hand-off), a runner back in 1 s, the save host's party whole 3-5 s
  after it reopened, the worst tick on any game through all of it 122 ms.
- Step 6: limits. Every co-op check holds the save host's and each runner's ms a tick, the worst tick through a handover
  or failure, and each friend's KB/s up and down, including through crossings and failures (`travelSmoke`, `failSmoke`).
  Time limits are set for a reference machine and grow with how slow this one is (`scripts/machineKit.ts`): measured at
  the start, every few seconds through a run, and again before a limit is called missed, with work that makes
  short-lived things as a game step does (on a busy machine a step slows by more than plain sums do). Typical and worst
  are held apart, so one memory sweep does not decide a check. On a quiet machine the limits are as written; with every
  core busy the checks found the machine 1.3-3.2 times slower and still passed.

## Split travel (src/sim/travel.ts, src/party/partyTravel.ts, wholeWorld.ts)
- One rule for every crossing: travellers leave a realm as a `Departure`, handed over by whoever runs it, and go to
  whoever runs the other realm. A realm nobody runs waits as an unclaimed record; the first of its friends to knock at the
  door runs it (`hold`: the order goes on the link they knocked on, with any travellers already on their way in it).
- The save host always runs the realm it stands in. Going into a realm a friend runs, it asks for it back (`give`),
  plays on meanwhile, and takes it from its copy if no answer comes in 10 s; the realm it left goes to a friend still in it
  (`packActive`) or is set aside. A realm set aside with a friend waiting in it is packed (`packStashed`) for that friend.
- A friend who leaves is sent on (`sendOn`: `go` to the party's door, `wait` ms first when the save host may not know yet);
  the door knows where each character is (`PartyTravel.locate`). A guest gives up after 40 hops in a row.
- Every character is in one place: playing, or waiting (`absent`, tagged with `leftIn`) in the realm it was left in.
  The save writes the whole world (`wholeWorld`): each runner's realm from its copy, travellers on their way at the
  way they took.

## Failures (src/party/partyDesk.ts, runner.ts, partyTravel.ts, realmRun.ts)
- A runner is lost when its party road has been gone 8 s (`LOST_MS`), quiet 20 s, or it knocks again with no road (its
  game started over). Its realm goes on from the save host's newest copy as an unclaimed record whose friends are the
  characters in that copy and anyone on their way there; the first to knock runs it. A crossing heard on an old turn's
  road (`cross`) still routes its travellers if the door does not know where they are.
- A runner sends travellers on only once its party road is open and the crossing has gone, and a runner whose turn is over
  waits (up to 10 s) for its unsent party messages, so a traveller is never sent to a door that does not know of them.
- The save host keeps its code in the save (`partyCode`) and opens the same door again after a reload, retrying a code
  still held by its old tab for 30 s. A runner that says hello to a save host with no runner for its realm, a realm it
  set aside and does not play in, is taken back as it runs (`takeBack`); copies go on from the runner's next one.
- Friends who lost the save host retry its door (8 tries over about 1.5 minutes) and so find it again.

## Party links (src/party/)
- `PartyDesk` (save host, beside its `NetSession`): the realm map. `assign` turns the old runner off and sends `run` (the realm's
  pack, an id block, the shared record, the weather) to the friend on their own link; the runner answers from its new station
  (`realmStation`: code, realm and turn), on a **party link** (first message `party`/`hello` with realm, turn, player).
  News, copies in 16 KB pieces, its players (`here`) and grant requests (`low`) come up it; the record (`journalFrom` the
  first changed line, `seen`, weather) goes down every 10 ticks when it changed, every 100 anyway.
- `RealmRun` (the friend): its own host on the realm's station; it rebases its outbox on each record, adopts the save host's
  weather, sends copy pieces while the link has room, at most 64 KB/s (`COPY_BURST`: a whole copy after a failover must not take a friend's upload), a new copy every 20 ticks at most and every 60 at least, waiting
  longer after a big one so copies average about 12 KB/s; after the link drops, or a dial to the save host never opens (it is reloading), it redials every 2 s and starts copies over (`again`).
- The code stays the party's door: a friend whose character is in a realm a friend runs is told `go` (the station); if it
  cannot reach the station (`hello.cannot`), the save host carries its link over the party link (`via`, `CarriedRoad`).
- A friend's guest gives up on a station that does not open in 8 s and goes back through the code.
