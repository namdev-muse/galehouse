// Galehouse v1.0.0 — screenshot sweep.
// Serves the game dir over local HTTP, loads it in a headless
// browser, and captures menu + gameplay + days 2/3 + fail states
// at 1280x720 (the README shots) plus 2560x1080 and 1080x2340
// size sweeps. CDP capture first (page.screenshot stalls under
// swiftshader at DSF 2, and canvas toDataURL is black without
// preserveDrawingBuffer).
// Run: node tests/screenshots.js
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';

const GAME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS_DIR = path.join(os.tmpdir(), 'galehouse-screenshots');
const DOCS_SHOTS = path.join(GAME_DIR, 'docs', 'screenshots');
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
const THREE_CACHE = path.join(os.tmpdir(), 'galehouse-three-0.160.0.module.js');
const THREE_CACHE_FALLBACKS = [
  path.join(os.tmpdir(), 'starwheel-three-0.160.0.module.js'),
  path.join(os.tmpdir(), 'carillon-three-0.160.0.module.js'),
  path.join(os.tmpdir(), 'copperdeep-three-0.160.0.module.js'),
  path.join(os.tmpdir(), 'harborlight-three-0.160.0.module.js'),
  path.join(os.tmpdir(), 'millwright-three-0.160.0.module.js'),
  path.join(os.tmpdir(), 'emberline-three-0.160.0.module.js'),
  path.join(os.tmpdir(), 'knight-vigil-three-0.160.0.module.js'),
  path.join(os.tmpdir(), 'cinder-reef-three-0.160.0.module.js'),
  path.join(os.tmpdir(), 'tidebound-foundry-three-0.160.0.module.js'),
];
async function fetchThreeModule() {
  for (const candidate of [THREE_CACHE, ...THREE_CACHE_FALLBACKS]) {
    try {
      const st = fs.statSync(candidate);
      if (st.size > 100000) return candidate;
    } catch { /* not cached yet */ }
  }
  await new Promise((resolve, reject) => {
    execFile('curl', ['-s', '-o', THREE_CACHE, THREE_URL], (err) => (err ? reject(err) : resolve()));
  });
  const st = fs.statSync(THREE_CACHE);
  if (st.size < 100000) throw new Error('downloaded Three.js module is unexpectedly small');
  return THREE_CACHE;
}
async function routeThree(page, cached) {
  await page.route(THREE_URL, (route) => route.fulfill({ path: cached, contentType: 'text/javascript' }));
  const addonCacheDir = path.join(os.tmpdir(), 'galehouse-three-addons');
  fs.mkdirSync(addonCacheDir, { recursive: true });
  const ADDONS = [
    'postprocessing/EffectComposer.js', 'postprocessing/RenderPass.js',
    'postprocessing/UnrealBloomPass.js', 'postprocessing/OutputPass.js',
    'postprocessing/ShaderPass.js', 'postprocessing/MaskPass.js',
    'postprocessing/Pass.js', 'shaders/CopyShader.js',
    'shaders/LuminosityHighPassShader.js', 'shaders/OutputShader.js',
    'environments/RoomEnvironment.js',
  ];
  for (const rel of ADDONS) {
    const cacheFile = path.join(addonCacheDir, rel.replaceAll('/', '__'));
    try {
      if (fs.statSync(cacheFile).size >= 100) continue;
    } catch { /* fetch below */ }
    await new Promise((resolve, reject) => {
      execFile('curl', ['-s', '-o', cacheFile, `https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/${rel}`], (err) => (err ? reject(err) : resolve()));
    });
  }
  await page.route('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/**', async (route) => {
    const url = route.request().url();
    const rel = url.split('/examples/jsm/')[1];
    const cacheFile = path.join(addonCacheDir, rel.replaceAll('/', '__'));
    try {
      const st = fs.statSync(cacheFile);
      if (st.size < 100) throw new Error('stale cache');
    } catch {
      await new Promise((resolve, reject) => {
        execFile('curl', ['-s', '-o', cacheFile, url], (err) => (err ? reject(err) : resolve()));
      });
    }
    await route.fulfill({ path: cacheFile, contentType: 'text/javascript' });
  });
}

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};
function findHeadlessShell() {
  const base = path.join(os.homedir(), '.cache', 'ms-playwright');
  try {
    for (const entry of fs.readdirSync(base)) {
      const candidate = path.join(base, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
      if (fs.existsSync(candidate)) return candidate;
    }
  } catch { /* cache dir missing */ }
  return null;
}
function loadPlaywright() {
  const require = createRequire(import.meta.url);
  const candidates = [
    '../node_modules/playwright-core',
    '../../copperdeep/node_modules/playwright-core',
  ];
  for (const c of candidates) {
    try { return require(fileURLToPath(new URL(c, import.meta.url))); } catch { /* try next */ }
  }
  throw new Error('playwright-core not found (looked in galehouse and copperdeep node_modules)');
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const file = path.join(GAME_DIR, urlPath === '/' ? 'index.html' : urlPath);
  if (!file.startsWith(GAME_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

const { chromium, firefox } = loadPlaywright();
const PW_BROWSER = process.env.PW_BROWSER || 'chromium';
const errors = [];
let browser;
try {
  const cachedThree = await fetchThreeModule();
  if (PW_BROWSER === 'firefox') {
    browser = await firefox.launch({ args: ['--no-sandbox'] });
  } else {
    const executablePath = findHeadlessShell();
    browser = await chromium.launch({
      ...(executablePath ? { executablePath } : {}),
      args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
    });
  }
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  fs.mkdirSync(DOCS_SHOTS, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 2,
    timezoneId: 'Asia/Bangkok',
  });
  const page = await context.newPage();
  await routeThree(page, cachedThree);
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
  page.on('pageerror', (err) => errors.push(`pageerror: ${String(err)}`));

  async function shotOn(pg, name) {
    // CDP with a long race: under swiftshader a frame can take 30-90s to
    // produce. page.screenshot's timeout kills the page, so there is no
    // fallback; a failed capture warns and continues (evidence only).
    try {
      const cdp = await pg.context().newCDPSession(pg);
      const { data } = await Promise.race([
        cdp.send('Page.captureScreenshot', { format: 'png' }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('CDP screenshot timed out after 90s')), 90000)),
      ]);
      fs.writeFileSync(path.join(SHOTS_DIR, name), Buffer.from(data, 'base64'));
    } catch (err) {
      console.log(`  (screenshot ${name} unavailable: ${err.message.split('\n')[0]} — continuing)`);
      return;
    }
    console.log('  shot ' + name);
  }
  async function shot(name) { await shotOn(page, name); }

  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.__galehouse, null, { timeout: 60000 });
  await page.waitForFunction(() => window.__galehouse.state.demo === true, null, { timeout: 60000 });
  await page.waitForTimeout(2500);
  await shot('menu-1280x720.png');

  await page.click('#btn-play', { timeout: 120000 });
  await page.waitForFunction(() => window.__galehouse.state.phase === 'playing', null, { timeout: 5000 });
  await page.waitForTimeout(1200);
  await shot('gameplay-1280x720.png');

  // Mid-tune + motion sequence (M5): walk the North Sail west.
  // Frame A — anticipation (turn 2, sails at rest, no grind yet).
  // Frame B — impact (turn 3, the sail square, grind pulse at 1,
  // dust bursting). Frame C — aftermath (pulse decaying, pop
  // rising). Frame D — settled (pulse back to 0). State-driven
  // waits, not wall-clock: under swiftshader a frame takes
  // seconds, but the pulse only moves on rAF ticks.
  await page.evaluate(() => {
    window.__galehouse.angle('s0', -1);
    window.__galehouse.angle('s0', -1);
  });
  await page.waitForFunction(() => window.__galehouse.info().turn === 2, null, { timeout: 60000 });
  await shot('motion-a-anticipation-1280x720.png');
  await page.evaluate(() => window.__galehouse.angle('s0', -1));
  await page.waitForFunction(() => window.__galehouse.info().turn === 3, null, { timeout: 60000 });
  await shot('motion-b-impact-1280x720.png');
  await page.waitForFunction(() => window.__galehouse.feel().grindPulse > 0 && window.__galehouse.feel().grindPulse < 0.6, null, { timeout: 300000, polling: 1000 });
  await shot('motion-c-aftermath-1280x720.png');
  await page.waitForFunction(() => window.__galehouse.feel().grindPulse === 0, null, { timeout: 300000, polling: 1000 });
  await shot('motion-d-settled-1280x720.png');
  await page.waitForTimeout(500);
  await shot('gameplay-mid-1280x720.png');

  // Clear day 1 (autopilot) for the complete screen.
  await page.evaluate(() => window.__galehouse.autopilot(1));
  await page.waitForFunction(() => window.__galehouse.info().phase === 'complete', null, { timeout: 120000 });
  await page.waitForTimeout(2500); // settle: swiftshader compositor lag
  await shot('complete-1280x720.png');

  // Day 2 (two orders) and day 3 (the first gear, late-game).
  const l2 = await context.newPage();
  await routeThree(l2, cachedThree);
  l2.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
  l2.on('pageerror', (err) => errors.push(`pageerror: ${String(err)}`));
  await l2.goto(`http://127.0.0.1:${port}/?mill=2&unlock=1`, { waitUntil: 'commit', timeout: 90000 });
  await l2.waitForFunction(() => window.__galehouse, null, { timeout: 60000 });
  await l2.waitForTimeout(1500);
  await shotOn(l2, 'mill2-1280x720.png');
  await l2.close();

  const l3 = await context.newPage();
  await routeThree(l3, cachedThree);
  l3.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
  l3.on('pageerror', (err) => errors.push(`pageerror: ${String(err)}`));
  await l3.goto(`http://127.0.0.1:${port}/?unlock=1`, { waitUntil: 'commit', timeout: 90000 });
  await l3.waitForFunction(() => window.__galehouse, null, { timeout: 60000 });
  await l3.evaluate(() => {
    window.__galehouse.startLevel(3);
    const s = window.__galehouse.solution(3);
    for (const a of s.path.slice(0, 4)) window.__galehouse.angle(a.sail, a.dir);
  });
  await l3.waitForTimeout(1200);
  await shotOn(l3, 'mill3-1280x720.png');
  // Fail state: waste day 1 until the wheat order goes stale
  // (deadline turn 6 — six wasted turns lose it late).
  await l3.evaluate(() => {
    window.__galehouse.startLevel(1);
    for (let i = 0; i < 6; i++) window.__galehouse.wait();
  });
  await l3.waitForTimeout(800);
  await shotOn(l3, 'gameover-late-1280x720.png');
  await l3.close();

  // Late game (M4 scorecard): day 12 ten turns in — the first
  // ten moves of the documented solver path (physics.js: s0+
  // s0- s0- s0- s2- s0+ s0+ s0+ s0+ s0+), one turn before the
  // turn-11 gust, wheat half ground, deadline 14 closing in.
  // No in-page solve: the D12 BFS is too slow under swiftshader.
  const l12 = await context.newPage();
  await routeThree(l12, cachedThree);
  l12.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
  l12.on('pageerror', (err) => errors.push(`pageerror: ${String(err)}`));
  await l12.goto(`http://127.0.0.1:${port}/?mill=12&unlock=1`, { waitUntil: 'commit', timeout: 90000 });
  await l12.waitForFunction(() => window.__galehouse, null, { timeout: 60000 });
  await l12.waitForFunction(() => window.__galehouse.state.phase === 'playing', null, { timeout: 90000 });
  await l12.evaluate(() => {
    const moves = [['s0', 1], ['s0', -1], ['s0', -1], ['s0', -1], ['s2', -1],
      ['s0', 1], ['s0', 1], ['s0', 1], ['s0', 1], ['s0', 1]];
    for (const [sail, dir] of moves) window.__galehouse.angle(sail, dir);
  });
  await l12.waitForFunction(() => window.__galehouse.info().turn === 10, null, { timeout: 60000 });
  await l12.waitForTimeout(1200);
  await shotOn(l12, 'mill12-late-1280x720.png');
  await l12.close();

  // Size sweep: ultrawide + portrait, active play on day 1.
  const wide = await context.newPage();
  await routeThree(wide, cachedThree);
  wide.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
  wide.on('pageerror', (err) => errors.push(`pageerror: ${String(err)}`));
  await wide.setViewportSize({ width: 2560, height: 1080 });
  await wide.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'commit', timeout: 90000 });
  await wide.waitForFunction(() => window.__galehouse, null, { timeout: 60000 });
  await wide.evaluate(() => {
    window.__galehouse.startLevel(1);
    window.__galehouse.angle('s0', -1);
  });
  await wide.waitForTimeout(1200);
  await shotOn(wide, 'gameplay-2560x1080.png');
  await wide.close();

  const tall = await context.newPage();
  await routeThree(tall, cachedThree);
  tall.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
  tall.on('pageerror', (err) => errors.push(`pageerror: ${String(err)}`));
  await tall.setViewportSize({ width: 1080, height: 2340 });
  await tall.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'commit', timeout: 90000 });
  await tall.waitForFunction(() => window.__galehouse, null, { timeout: 60000 });
  await tall.evaluate(() => {
    window.__galehouse.startLevel(1);
    window.__galehouse.angle('s0', -1);
  });
  await tall.waitForTimeout(1200);
  await shotOn(tall, 'gameplay-1080x2340.png');
  await tall.close();

  // README shots: menu, active play, complete, gear day, late
  // game, fail state, and the motion sequence (M5 evidence).
  for (const name of ['menu-1280x720.png', 'gameplay-1280x720.png', 'gameplay-mid-1280x720.png', 'complete-1280x720.png', 'mill3-1280x720.png', 'mill12-late-1280x720.png', 'gameover-late-1280x720.png', 'motion-a-anticipation-1280x720.png', 'motion-b-impact-1280x720.png', 'motion-c-aftermath-1280x720.png', 'motion-d-settled-1280x720.png']) {
    const src = path.join(SHOTS_DIR, name);
    if (!fs.existsSync(src)) { console.log('  (docs copy skipped — no capture: ' + name + ')'); continue; }
    fs.copyFileSync(src, path.join(DOCS_SHOTS, name));
    console.log('  docs copy ' + name);
  }

  console.log(`\nscreenshots: done; ${errors.length} console/page errors`);
  if (errors.length) console.error(errors.join('\n'));
  if (errors.length > 0) process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.close();
}
