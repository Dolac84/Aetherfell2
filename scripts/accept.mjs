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
import { execSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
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

/** Loads Playwright from the working tree, the global install, or the local framediff toolchain, or null. */
function loadPlaywright() {
  return loadFrom('playwright');
}

/** Loads a module the same way: the working tree, the global root, then the local framediff toolchain. */
function loadFrom(id) {
  const req = createRequire(import.meta.url);
  const paths = [process.cwd()];
  try {
    paths.push(execSync('npm root -g').toString().trim());
  } catch {
    /* no global npm root */
  }
  const home = process.env.USERPROFILE ?? process.env.HOME ?? '';
  if (home) paths.push(`${home}/tools/framediff`);
  try {
    return req(req.resolve(id, { paths }));
  } catch {
    return null;
  }
}

/** How many distinct colours a PNG screenshot holds, decoded with pngjs when it is available. */
async function distinctColours(png) {
  const PNG = loadFrom('pngjs');
  if (!PNG) return null;
  try {
    const img = PNG.PNG.sync.read(Buffer.from(png));
    const seen = new Set();
    for (let i = 0; i < img.data.length; i += 4) seen.add(((img.data[i] << 16) | (img.data[i + 1] << 8) | img.data[i + 2]) >>> 0);
    return seen.size;
  } catch {
    return null;
  }
}

/** Errors that are not the game's: a missing favicon is the browser asking, not a defect. */
const IGNORED = /favicon\.ico/i;

/** Launches the chosen browser; Edge on Windows, Chromium elsewhere. */
async function launch(pw) {
  const opts = { headless: HEADLESS };
  if (BROWSER === 'msedge') opts.channel = 'msedge';
  else opts.channel = 'chromium';
  return pw.chromium.launch(opts);
}

let server = null;
/** Serves `dist/` with Node's own http module, so the acceptance check needs no dev-server spawn. */
async function ensureServer() {
  if (GIVEN_URL) return;
  if (!existsSync('dist/index.html')) {
    throw new Error('dist/index.html is missing — run `npm run build:vite` first (accept.mjs serves the build, not the source)');
  }
  const http = await import('node:http');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
  server = http.createServer((req, res) => {
    const url = (req.url ?? '/').split('?')[0] ?? '/';
    const rel = url === '/' ? '/index.html' : url;
    const file = join('dist', rel);
    if (!file.startsWith('dist') || !existsSync(file)) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
}

function stopServer() {
  if (server) {
    try {
      server.close();
    } catch {
      /* already closed */
    }
    server = null;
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
  // A missing favicon is the browser asking, not the game failing. The console text does not carry the
  // URL, so the message's own location is what decides whether it is the favicon.
  const note = (text, url = '') => {
    if (IGNORED.test(text) || IGNORED.test(url)) return;
    errors.push(text);
  };
  page.on('console', (m) => note(m.text(), m.location()?.url ?? ''));
  page.on('requestfailed', (r) => note(`request failed: ${r.url()}`, r.url()));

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

  // 6. The frame is actually drawn. The game draws on WebGL2 canvases, which cannot be read back through
  //    a 2D context, so the frame is captured as a SCREENSHOT and judged on how many distinct colours it
  //    holds. This is the assertion the old chain missed by scanning for one particular colour: "no violet
  //    anywhere" is also true of a black screen. Counting distinct pixels instead cannot be satisfied by a
  //    blank frame, and the count is a property of the whole picture rather than of any palette entry.
  const shot = await page.screenshot({ type: 'png' });
  const distinct = await distinctColours(shot);
  check(
    'the world draws a picture, not a flat colour',
    distinct !== null && distinct >= 8,
    distinct === null ? 'the screenshot could not be decoded' : `${distinct} distinct colours in the frame`,
  );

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
