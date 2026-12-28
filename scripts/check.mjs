// One runner for every check, with short output (only failures + one summary line per script).
// Usage: node scripts/check.mjs [area|script ...] [--no-tsc] [--verbose]
//   npm run check combat        tsc + the combat checks
//   npm run check all           tsc + every scripts/*Smoke.ts (what CI runs)
//   npm run check gearSmoke     tsc + one script
// Runs every listed script (side by side, one per CPU core) even if one fails; exits 1 if anything failed.
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { readdirSync } from 'node:fs';

// Area -> checks. Keep in step with the "Checks" line of each docs/<area>.md.
const AREAS = {
  combat: ['sceneSmoke', 'aimSmoke', 'fightChoiceSmoke', 'mechanicsSmoke', 'runebookSmoke', 'runeDrawSmoke', 'runeShowSmoke', 'spellPagesSmoke', 'casterSmoke', 'castSmoke', 'spellFormsSmoke', 'soundRuneSmoke', 'fireSmoke', 'gearSmoke', 'outfitSmoke', 'limbSmoke', 'rescueSmoke', 'chargeSmoke', 'fightSmoke', 'torchSmoke', 'torchFireSmoke', 'senseSmoke', 'stealthSmoke', 'wilesSmoke', 'fallSmoke', 'motionSmoke', 'blowFeelSmoke', 'bowSmoke'],
  realms: ['treasureSmoke', 'termsSmoke', 'journeySmoke', 'volumeSmoke', 'fineSmoke', 'doorSmoke', 'swingSmoke', 'realmSmoke', 'passageSmoke', 'stairSmoke', 'underSmoke', 'underLifeSmoke', 'dripSmoke', 'dwellersSmoke', 'linkSmoke', 'tierSmoke', 'skylightSmoke', 'matterSmoke', 'matterFireSmoke', 'craftSmoke', 'shipSmoke', 'shipKindsSmoke', 'helmSmoke', 'boatSmoke', 'harbourSmoke', 'fishSmoke', 'seaSmoke', 'surfSmoke', 'adriftSmoke', 'beastSmoke', 'darkRiverSmoke', 'crewSmoke', 'fleetSmoke', 'delveSmoke', 'wreckSmoke', 'dwellerFamilySmoke'],
  world: ['aheadSmoke', 'tallGrassSmoke', 'fastTravelSmoke', 'winterSmoke', 'livingTownSmoke', 'worldSmoke', 'seasonSmoke', 'yearSmoke', 'snowSmoke', 'iceSmoke', 'settlementSmoke', 'riverTownSmoke', 'citySmoke', 'gateSmoke', 'waysSmoke', 'waterSmoke', 'riverSmoke', 'matterSmoke', 'matterFireSmoke', 'raidSmoke', 'wonderSmoke', 'heartSmoke', 'heartShipSmoke', 'countrySmoke'],
  render: ['artSmoke', 'paintPoolSmoke', 'styleSmoke', 'depthSmoke', 'skySmoke', 'weatherSmoke', 'splashSmoke', 'particleSmoke', 'warpSmoke', 'screenFeelSmoke', 'eyesSmoke', 'swaySmoke', 'breathSmoke', 'fogSmoke', 'seaViewSmoke', 'surfSmoke', 'poseSmoke', 'viewSmoke', 'biteSmoke', 'lookSmoke', 'cullSmoke', 'miniMapSmoke', 'tracksSmoke', 'viewStainsSmoke', 'airDustSmoke', 'leafSmoke', 'seasonSmoke', 'causticsSmoke', 'flashSmoke', 'mossSmoke', 'groundSmoke', 'arrivalSmoke', 'shaderSmoke'],
  rpg: ['sceneSmoke', 'campSmoke', 'giftSmoke', 'graveSmoke', 'lookSmoke', 'taleSmoke', 'shopSmoke', 'captiveSmoke', 'actSmoke', 'familySmoke', 'gatherSmoke', 'makingSmoke', 'footingSmoke', 'stationSmoke', 'orderSmoke', 'scrollSmoke', 'buildSmoke', 'pieceSmoke', 'fightSmoke', 'townSmoke', 'barkSmoke', 'partySmoke', 'climbSmoke', 'saveSlotSmoke', 'mechanicsSmoke', 'simSmoke', 'cheatsSmoke', 'dataSmoke', 'gearSmoke', 'outfitSmoke', 'senseSmoke', 'stealthSmoke', 'handsSmoke', 'glideSmoke', 'wilesSmoke', 'peopleSmoke', 'lifeSmoke', 'wildSmoke', 'tradeSmoke', 'questSmoke', 'creditSmoke', 'companionSmoke', 'nightLightSmoke', 'downedSmoke', 'raidSmoke', 'homeRaidSmoke', 'placeSmoke', 'goodsSmoke', 'rackSmoke', 'healerSmoke', 'bereftSmoke', 'eventQuestSmoke', 'homesSmoke', 'jobSmoke', 'bandSmoke', 'bandLiveSmoke', 'lawSmoke', 'deedSmoke', 'aftermathSmoke', 'needsSmoke', 'restSmoke', 'mineSmoke', 'travellerLiveSmoke', 'fieldSmoke', 'herdSmoke', 'paceSmoke', 'snowSmoke', 'readSmoke', 'scoreSmoke', 'rideSmoke', 'fareSmoke', 'sleepSmoke', 'steedSmoke'],
  content: ['dataSmoke', 'mechanicsSmoke'],
  audio: ['soundSmoke', 'foleySmoke', 'mechanicsSmoke', 'musicSmoke', 'harmonySmoke', 'timeSmoke', 'melodySmoke', 'orchestraSmoke', 'ensembleSmoke', 'roomSmoke', 'vibeSmoke'],
  multiplayer: ['coopSmoke', 'giveSmoke', 'netSmoke', 'crowdSmoke', 'authoritySmoke', 'realmPackSmoke', 'sessionSmoke', 'splitSmoke', 'travelSmoke', 'failSmoke'],
  ui: [],
};

/** Smokes with checks on how many ms a step takes. */
const TIMED = new Set(['citySmoke', 'heartSmoke', 'simSmoke', 'crowdSmoke', 'sessionSmoke', 'realmPackSmoke', 'splitSmoke', 'travelSmoke', 'failSmoke', 'causticsSmoke']);
/** The game's off-thread squeezing, done on the checks' own clock (scripts/fflateKit.ts says why). */
const FFLATE_KIT = {
  name: 'fflate-kit',
  setup(b) {
    b.onResolve({ filter: /^fflate$/ }, () => ({ path: `${process.cwd()}/scripts/fflateKit.ts` }));
  },
};
/**
 * Every check rolls the same dice each run: the sim has its own (ctx.rng), but particles, party codes and ids use
 * Math.random, and a check that passed or failed by luck could not be run again to see why.
 */
const SAME_DICE = 'Math.random=(()=>{let a=0x9e3779b9;return()=>{a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};})();';
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const names = args.filter((a) => !a.startsWith('--'));
const allSmokes = readdirSync('scripts').filter((f) => f.endsWith('Smoke.ts')).map((f) => f.slice(0, -3)).sort();

const wanted = new Set();
for (const n of names.length ? names : ['all']) {
  if (n === 'all') allSmokes.forEach((s) => wanted.add(s));
  else if (n in AREAS) AREAS[n].forEach((s) => wanted.add(s));
  else if (allSmokes.includes(n)) wanted.add(n);
  else if (allSmokes.includes(`${n}Smoke`)) wanted.add(`${n}Smoke`);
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

const list = [...wanted];
if (list.length) {
  const outdir = 'node_modules/.cache/check';
  await build({
    entryPoints: list.map((s) => `scripts/${s}.ts`),
    bundle: true, platform: 'node', format: 'esm', outdir, logLevel: 'warning',
    plugins: [FFLATE_KIT],
    banner: { js: SAME_DICE },
  });
  const results = new Array(list.length);
  // Scripts that time steps in ms run alone afterwards: beside other checks on a small CI box they measure the crowding.
  const timed = list.map((s, i) => (TIMED.has(s) ? i : -1)).filter((i) => i >= 0);
  const pool = list.map((_, i) => i).filter((i) => !TIMED.has(list[i]));
  let next = 0;
  const worker = async () => {
    while (next < pool.length) {
      const i = pool[next++];
      results[i] = run('node', [`${outdir}/${list[i]}.js`]);
      await results[i];
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - (tsc ? 1 : 0)) }, worker));
  if (tsc) await tsc;
  for (const i of timed) await (results[i] = run('node', [`${outdir}/${list[i]}.js`]));
  if (tsc) await reportTsc();
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const { status, out } = await results[i];
    const lines = out.split('\n');
    const pass = lines.filter((l) => l.startsWith('PASS')).length;
    const fails = lines.filter((l) => l.startsWith('FAIL'));
    const ok = status === 0 && fails.length === 0;
    if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${s} (${pass} pass, ${fails.length} fail)`);
    if (verbose) console.log(out.trim());
    else if (!ok) console.log(fails.length ? fails.slice(0, 15).join('\n') : tail(out, 12));
  }
}
if (tsc && !list.length) await reportTsc();

console.log(bad ? `${bad} check(s) failed` : 'all green');
process.exit(bad ? 1 : 0);
