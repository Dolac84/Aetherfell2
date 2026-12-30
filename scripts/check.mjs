// One runner for every check, with short output (only failures + one summary line per script).
// Usage: node scripts/check.mjs [area|script ...] [--no-tsc] [--verbose] [--fresh] [--record=file]
//   npm run check combat        tsc + the combat checks
//   npm run check all           tsc + every scripts/*Smoke.ts (what CI runs)
//   npm run check gearSmoke     tsc + one script
// A check whose code is unchanged since it last passed (here or on GitHub) is not run again; --fresh runs it anyway
// (--whole: with the content tables it cannot reach left in, scripts/prune.mjs).
// Runs every other listed script (side by side, one per CPU core) even if one fails; exits 1 if anything failed.
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { readdirSync } from 'node:fs';
import { bundleChecks, loadPassed, MINE, OUTDIR, savePassed, TIMED, today } from './passed.mjs';

// Area -> checks. Keep in step with the "Checks" line of each docs/<area>.md.
const AREAS = {
  combat: ['warnSmoke', 'sceneSmoke', 'aimSmoke', 'fightChoiceSmoke', 'mechanicsSmoke', 'runebookSmoke', 'runeDrawSmoke', 'runeShowSmoke', 'spellPagesSmoke', 'casterSmoke', 'castSmoke', 'spellFormsSmoke', 'soundRuneSmoke', 'fireSmoke', 'gearSmoke', 'outfitSmoke', 'limbSmoke', 'rescueSmoke', 'chargeSmoke', 'fightSmoke', 'torchSmoke', 'torchFireSmoke', 'senseSmoke', 'stealthSmoke', 'wilesSmoke', 'fallSmoke', 'motionSmoke', 'blowFeelSmoke', 'bowSmoke'],
  realms: ['treasureSmoke', 'termsSmoke', 'journeySmoke', 'volumeSmoke', 'fineSmoke', 'doorSmoke', 'swingSmoke', 'realmSmoke', 'passageSmoke', 'stairSmoke', 'underSmoke', 'foodWebSmoke', 'bandsBelowSmoke', 'underLifeSmoke', 'dripSmoke', 'dwellersSmoke', 'linkSmoke', 'tierSmoke', 'skylightSmoke', 'matterSmoke', 'matterFireSmoke', 'craftSmoke', 'shipSmoke', 'shipKindsSmoke', 'helmSmoke', 'boatSmoke', 'harbourSmoke', 'fishSmoke', 'seaSmoke', 'surfSmoke', 'adriftSmoke', 'beastSmoke', 'darkRiverSmoke', 'crewSmoke', 'fleetSmoke', 'delveSmoke', 'wreckSmoke', 'dwellerFamilySmoke'],
  world: ['warnSmoke', 'wardSmoke', 'aheadSmoke', 'tallGrassSmoke', 'fastTravelSmoke', 'winterSmoke', 'livingTownSmoke', 'worldSmoke', 'seasonSmoke', 'yearSmoke', 'snowSmoke', 'iceSmoke', 'settlementSmoke', 'riverTownSmoke', 'citySmoke', 'gateSmoke', 'waysSmoke', 'waterSmoke', 'riverSmoke', 'matterSmoke', 'matterFireSmoke', 'raidSmoke', 'wonderSmoke', 'heartSmoke', 'heartShipSmoke', 'countrySmoke'],
  render: ['bagHandSmoke', 'artSmoke', 'paintPoolSmoke', 'styleSmoke', 'depthSmoke', 'skySmoke', 'weatherSmoke', 'splashSmoke', 'particleSmoke', 'warpSmoke', 'screenFeelSmoke', 'eyesSmoke', 'swaySmoke', 'stillSmoke', 'breathSmoke', 'fogSmoke', 'seaViewSmoke', 'surfSmoke', 'poseSmoke', 'viewSmoke', 'biteSmoke', 'lookSmoke', 'cullSmoke', 'roofShadeSmoke', 'miniMapSmoke', 'tracksSmoke', 'viewStainsSmoke', 'airDustSmoke', 'leafSmoke', 'seasonSmoke', 'causticsSmoke', 'flashSmoke', 'mossSmoke', 'groundSmoke', 'arrivalSmoke', 'shaderSmoke', 'handDeedSmoke'],
  rpg: ['stanceSmoke', 'wardSmoke', 'sceneSmoke', 'campSmoke', 'giftSmoke', 'graveSmoke', 'lookSmoke', 'taleSmoke', 'shopSmoke', 'captiveSmoke', 'actSmoke', 'familySmoke', 'gatherSmoke', 'makingSmoke', 'footingSmoke', 'stationSmoke', 'orderSmoke', 'scrollSmoke', 'buildSmoke', 'pieceSmoke', 'fightSmoke', 'townSmoke', 'barkSmoke', 'partySmoke', 'climbSmoke', 'saveSlotSmoke', 'mechanicsSmoke', 'simSmoke', 'cheatsSmoke', 'dataSmoke', 'gearSmoke', 'outfitSmoke', 'senseSmoke', 'stealthSmoke', 'handsSmoke', 'glideSmoke', 'wilesSmoke', 'fleeSmoke', 'peopleSmoke', 'lifeSmoke', 'wildSmoke', 'tradeSmoke', 'questSmoke', 'creditSmoke', 'companionSmoke', 'nightLightSmoke', 'downedSmoke', 'raidSmoke', 'homeRaidSmoke', 'placeSmoke', 'goodsSmoke', 'rackSmoke', 'healerSmoke', 'bereftSmoke', 'eventQuestSmoke', 'homesSmoke', 'jobSmoke', 'bandSmoke', 'bandLiveSmoke', 'lawSmoke', 'deedSmoke', 'aftermathSmoke', 'needsSmoke', 'restSmoke', 'mineSmoke', 'travellerLiveSmoke', 'fieldSmoke', 'herdSmoke', 'paceSmoke', 'snowSmoke', 'readSmoke', 'scoreSmoke', 'comingSmoke', 'rideSmoke', 'fareSmoke', 'sleepSmoke', 'steedSmoke'],
  content: ['dataSmoke', 'mechanicsSmoke'],
  audio: ['warnSmoke', 'soundSmoke', 'foleySmoke', 'mechanicsSmoke', 'musicSmoke', 'harmonySmoke', 'timeSmoke', 'melodySmoke', 'orchestraSmoke', 'ensembleSmoke', 'roomSmoke', 'vibeSmoke'],
  multiplayer: ['coopSmoke', 'coopFeelSmoke', 'giveSmoke', 'netSmoke', 'crowdSmoke', 'authoritySmoke', 'realmPackSmoke', 'sessionSmoke', 'splitSmoke', 'travelSmoke', 'failSmoke'],
  ui: [],
  // The assertion-backed chain, runnable by area as well as by name.
  chain: ['simcheck', 'contentcheck', 'rendercheck', 'threecheck', 'nettest', 'edgecheck', 'integration', 'anycheck', 'importcheck'],
};

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const names = args.filter((a) => !a.startsWith('--'));
const allSmokes = readdirSync('scripts').filter((f) => f.endsWith('Smoke.ts')).map((f) => f.slice(0, -3)).sort();
// The assertion-backed chain, written as <area>check.ts beside the <area>Smoke.ts suites.
const allChecks = readdirSync('scripts')
  .filter((f) => /check\.ts$/.test(f) && !/Smoke/.test(f) && !/^checkKit\./.test(f) && !/^shaderScan\./.test(f))
  .map((f) => f.slice(0, -3))
  .sort();
// The assertion-backed chain keeps the old chain's names, which do not all end in 'check'.
const CHAIN = ['simcheck', 'contentcheck', 'rendercheck', 'threecheck', 'nettest', 'edgecheck', 'integration', 'anycheck', 'importcheck']
  .filter((s) => readdirSync('scripts').includes(`${s}.ts`));
const allSuites = [...new Set([...allSmokes, ...allChecks, ...CHAIN])].sort();

const wanted = new Set();
for (const n of names.length ? names : ['all']) {
  if (n === 'all') allSuites.forEach((s) => wanted.add(s));
  else if (n in AREAS) AREAS[n].forEach((s) => wanted.add(s));
  else if (allSuites.includes(n)) wanted.add(n);
  else if (allSuites.includes(`${n}Smoke`)) wanted.add(`${n}Smoke`);
  else {
    console.error(`unknown area/script "${n}". Areas: ${Object.keys(AREAS).join(', ')}, all`);
    process.exit(2);
  }
}

const verbose = flags.has('--verbose');
let bad = 0;
const tail = (s, n) => s.trim().split('\n').slice(-n).join('\n');

const run = (cmd, argv) => new Promise((res) => {
  const c = spawn(cmd, argv, { shell: process.platform === 'win32' });
  let out = '';
  c.stdout.on('data', (d) => { out += d; });
  c.stderr.on('data', (d) => { out += d; });
  c.on('close', (status) => res({ status, out }));
});

const tsc = flags.has('--no-tsc') ? null : run('npx', ['tsc', '--noEmit']);
async function reportTsc() {
  const t = await tsc;
  if (t.status === 0) return console.log('ok   tsc');
  bad++;
  const out = t.out.trim().split('\n');
  console.log(`FAIL tsc (${out.filter((l) => l.includes('error TS')).length} errors)`);
  console.log(out.slice(0, 20).join('\n'));
}

const asked = [...wanted];
if (asked.length) {
  const [prints, { passed }] = await Promise.all([bundleChecks(asked, { whole: flags.has('--whole') }), loadPassed([MINE], !flags.has('--fresh'))]);
  const list = flags.has('--fresh') ? asked : asked.filter((s) => !passed.has(prints[s]));
  const results = new Array(list.length);
  const secs = [];
  const record = new Map();
  const runOne = (i) => {
    const s = list[i];
    const t = Date.now();
    results[i] = run('node', [`${OUTDIR}/${s}.js`]).then((r) => {
      secs[i] = (Date.now() - t) / 1000;
      r.ok = r.status === 0 && !/^FAIL/m.test(r.out);
      if (r.ok) record.set(prints[s], [prints[s], s, today(), secs[i].toFixed(1)]);
      return r;
    });
    return results[i];
  };
  // Scripts that time steps in ms run alone afterwards: beside other checks on a small CI box they measure the crowding.
  const timed = list.map((s, i) => (TIMED.has(s) ? i : -1)).filter((i) => i >= 0);
  const pool = list.map((_, i) => i).filter((i) => !TIMED.has(list[i]));
  let next = 0;
  const worker = async () => { while (next < pool.length) await runOne(pool[next++]); };
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - (tsc ? 1 : 0)) }, worker));
  if (tsc) await tsc;
  for (const i of timed) await runOne(i);
  if (tsc) await reportTsc();
  let lines = 0;
  for (let i = 0; i < list.length; i++) {
    const { ok, out } = await results[i];
    const fails = out.split('\n').filter((l) => l.startsWith('FAIL'));
    lines += out.split('\n').filter((l) => l.startsWith('PASS')).length;
    if (!ok) {
      bad++;
      console.log(`FAIL ${list[i]} (${fails.length} fail)`);
      if (!verbose) console.log(fails.length ? fails.slice(0, 15).join('\n') : tail(out, 12));
    }
    if (verbose) console.log(`${list[i]}, ${secs[i].toFixed(1)} s\n${out.trim()}`);
  }
  for (const [k, l] of record) passed.set(k, l);
  savePassed(MINE, passed);
  const file = args.find((a) => a.startsWith('--record='))?.slice(9);
  if (file) savePassed(file, record);
  const slow = list.map((s, i) => [s, secs[i]]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s, t]) => `${s} ${t.toFixed(0)} s`).join(', ');
  console.log(`${list.length} checks run (${lines} things tried${slow ? `; slowest ${slow}` : ''}), ${asked.length - list.length} skipped: same code already passed`);
}
if (tsc && !asked.length) await reportTsc();

console.log(bad ? `${bad} check(s) failed` : 'all green');
process.exit(bad ? 1 : 0);
