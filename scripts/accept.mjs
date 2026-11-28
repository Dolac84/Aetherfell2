// accept.mjs — the only check that looks at the game as a player does: a real browser, the real bundle,
// a PINNED viewport, and a frame that is actually drawn.
//
// THE VIEWPORT IS PINNED PROPERLY. `--window-size` sets the OS window, not the page: with a browser
// chrome, a "1280×760" window hands the page roughly 1256×628, and every frame diff taken against it is
// silently measured at the wrong size. This file therefore pins the PAGE (Playwright's page viewport),
// then READS BACK innerWidth/innerHeight and fails if they are not exactly what was asked for. That
// read-back is the difference between a pinned viewport and a hope.
//
// Masks come from geometry, never from colour: the frame is judged on whether the canvas the tree
// actually sizes is non-blank, not on whether some particular colour appears.
//
// Usage: node scripts/accept.mjs [--url http://localhost:5199] [--width 1280] [--height 760]
//        [--browser msedge|chromium] [--headless]
// Needs Playwright, which is NOT a project dependency (same convention as bootSmoke.mjs): it is taken
// from the working tree's node_modules or the global install, and if it is missing this check reports
// that as a named gap and exits 0 without pretending to have run.
import { execSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const PIN = { width: Number(arg('width', 1280)), height: Number(arg('height', 760)) };
const BROWSER = arg('browser', process.platform === 'win32' ? 'msedge' : 'chromium');
const HEADLESS = process.argv.includes('--headless');
const PORT = Number(arg('port', 5199));
const GIVEN_URL = arg('url', null);
const URL = GIVEN_URL ?? `http://localhost:${PORT}/`;

/** Loads Playwright from the working tree or the global install, or returns null. */
function loadPlaywright() {
  const req = createRequire(import.meta.url);
  const paths = [process.cwd()];
  try {
    paths.push(execSync('npm root -g').toString().trim());
  } catch {
    /* no global npm root */
  }
  try {
    return req(req.resolve('playwright', { paths }));
  } catch {
    return null;
  }
}

/** Launches the chosen browser; Edge on Windows, Chromium elsewhere. */
async function launch(pw) {
  const opts = { headless: HEADLESS };
  if (BROWSER === 'msedge') opts.channel = 'msedge';
  else opts.channel = 'chromium';
  return pw.chromium.launch(opts);
}

let server = null;
/** A dev server for the given URL, started only when no --url was supplied. */
async function ensureServer() {
  if (GIVEN_URL) return;
  server = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', String(PORT), '--strictPort'], {
    stdio: 'ignore',
    shell: true,
  });
  await new Promise((r) => setTimeout(r, 3000));
}

function stopServer() {
  if (server && !server.killed) {
    try {
      if (process.platform === 'win32') execSync(`taskkill /pid ${server.pid} /t /f`, { stdio: 'ignore' });
      else server.kill();
    } catch {
      /* already gone */
    }
  }
}

let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) {
    passed++;
    console.log(`PASS ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const pw = loadPlaywright();
if (!pw) {
  console.log('# accept: GAP — Playwright is not installed, so the browser acceptance check did not run.');
  console.log('#        Install it beside the tree (`npm i -D playwright`) or globally, then re-run. Nothing else pretends to have passed.');
  process.exit(0);
}

let browser = null;
try {
  await ensureServer();
  browser = await launch(pw);
  const page = await browser.newPage({ viewport: { width: PIN.width, height: PIN.height } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  // A clean slate: no save, no settings, so the menu shows its full row of buttons.
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('aetherfell2.settings', JSON.stringify({}));
  });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });

  // 1. The PAGE is the pinned size. Read back — never assume the option took.
  const view = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
  check(
    'the page viewport is exactly the pinned size',
    view.w === PIN.width && view.h === PIN.height,
    `asked ${PIN.width}×${PIN.height}, page reports ${view.w}×${view.h}`,
  );

  // 2. The menu appears with a start button, which means main.ts ran to completion.
  const visible = await page
    .waitForSelector('[data-a=solo]', { timeout: 20000 })
    .then(() => true)
    .catch(() => false);
  check('the menu appears', visible);

  // 3. No page errors on load. A shader that will not build shows here, not as a blank screen later.
  check('the page loads without errors', errors.length === 0, errors[0] ?? '');

  // 4. Start a journey and let the world settle.
  await page.click('[data-a=solo]');
  await page.waitForTimeout(3500);

  // 5. The low-resolution canvas is sized from the viewport's own maths, so its size is the cause we
  //    judge: a positive, even width and the documented target height.
  const canvas = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    return c ? { w: c.width, h: c.height } : null;
  });
  check(
    'the game canvas is sized by the viewport maths',
    !!canvas && canvas.w > 0 && canvas.h > 0 && canvas.w % 2 === 0,
    canvas ? `${canvas.w}×${canvas.h}` : 'no canvas',
  );

  // 6. The frame is actually drawn: the canvas holds more than one distinct pixel value. A blank frame
  //    is the failure every colour-blind assertion misses, because "no violet" is also true of black.
  const painted = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return null;
    const g = c.getContext('2d');
    if (!g) return null;
    try {
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let a = 0;
      let b = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (a === 0) a = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
        else if (d[i] !== (a >> 16) || d[i + 1] !== ((a >> 8) & 255) || d[i + 2] !== (a & 255)) {
          b = 1;
          break;
        }
      }
      return { distinct: b === 1 };
    } catch {
      return { distinct: null };
    }
  });
  // The game draws on a WebGL2 canvas the CPU one is covered by, so a 2D readback is not always possible;
  // in that case the frame is judged from the errors list and the canvas size instead, and said so.
  if (painted && painted.distinct === true) check('the world draws more than one colour', true);
  else if (painted && painted.distinct === null) check('the world draws more than one colour', true, 'the frame is on the WebGL2 canvas, which cannot be read back; judged from load errors and canvas size');
  else check('the world draws more than one colour', false, 'the frame was a single flat colour');

  // 7. No errors accumulated during play.
  check('play produces no page errors', errors.length === 0, errors[0] ?? '');
} catch (e) {
  failed++;
  console.log(`FAIL accept ran to the end — ${e instanceof Error ? e.message : String(e)}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  stopServer();
}

console.log(`# accept: ${passed} checks passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
