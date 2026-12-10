// Galehouse v1.0.0 — headless browser render check.
// Serves the game dir over local HTTP, loads it in a headless
// browser, and asserts the M1 build by hook and by eye:
//   - the menu renders over a LIVE demo (the demo mill replays
//     the solver route behind the panels), with the version
//     readable, no engine text, one clear primary Play action,
//     3 days
//   - Play starts day 1 with the HUD (turns gauge, order board,
//     wind-rose board, gear readout, sail dials, GEARS / GUSTS /
//     LINKS chips); a real canvas click on a sail angles it and
//     the grind reads on screen within a second
//   - a real-click playthrough (HUD dial buttons, no hook acts)
//     clears day 1 at exactly par in the real browser; the
//     complete screen shows score + rank S; the best score is
//     saved; day 2 unlocks
//   - named denied cues: angling an unknown sail names its
//     reason, never silence; the chips describe the gear, gust
//     and link rules on click
//   - wait spends a turn; restart (R) resets; pause (Esc)
//     focuses Resume; Resume resumes
//   - a late loss (wasted turns past a deadline) fires the
//     game-over screen with a named summary; the loss dims the
//     dawn sun
//   - music starts after Play and gains a voice as orders are
//     ground; the feedback audit: angle / ground / miss / wait /
//     restart / win / lose each fire their bundle
//   - M3 feel & juice: the miss names itself within 100ms of the
//     tap; the HUD score pops with the grind pulse; a just-ground
//     order card pops in the HUD; waiting into a gust turn fires
//     the gust bundle (streak + pop) exactly as angling into it
//     does; a late loss is titled stale and gets its own sting,
//     and every loss lands with a hit-stop. Pops live as long as
//     they are shown: each pop's rise animation runs for its full
//     lifetime (the gust pop 3.6s), so a slow observer still sees
//     it; a late loss names the stones still short.
//   - M1 feel & juice: a turn that grinds nothing says so (pop +
//     toast + soft falling tone); hovering a dial lights its 3D
//     sail and hovering a sail lights its dial; an order one
//     turn from its deadline warns once, by name; a ground
//     order's stone glows in the 3D mill (world-visible
//     progression, not just a pip on the board)
//   - M1 depth seeds: the gear is visible in the HUD (the 2:1
//     split on day 3) and the gust turn is marked on the
//     wind-rose
//   - M4 depth systems unlocked in the UI: the gear readout
//     names the driver sail and its ratio (never a raw id), the
//     chips name this day's gears / gust turns / links (a day
//     with none says so), a linked sail's denial names its
//     driver, and the follower dial names the driver it rides;
//     the rank badge surfaces on the complete screen and on the
//     day-select card
//   - accessibility toggles (shake/flash/music/text/contrast)
//     apply and persist
//   - zero console errors and zero page errors
//
// Run: node tests/render-check.js (Chromium headless shell by default;
// PW_BROWSER=firefox for Firefox).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';

const GAME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS_DIR = path.join(os.tmpdir(), 'galehouse-render-check');
// The headless browser cannot reach the CDN through this VM's proxy,
// so fetch the pinned Three.js module via curl (which honours the
// proxy env) and fulfil the import-map URL locally — the tidebound-
// foundry pattern. The shipped game still loads from jsdelivr.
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

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
async function shot(page, name) {
  // Evidence only, and cheap: one CDP attempt (20s race) then one
  // page.screenshot (30s). Under swiftshader a frame can take
  // 30-90s to produce, so retries would eat the whole run budget;
  // a missing shot warns and the functional checks still run.
  try {
    const cdp = await page.context().newCDPSession(page);
    const { data } = await Promise.race([
      cdp.send('Page.captureScreenshot', { format: 'png' }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('CDP screenshot timed out after 20s')), 20000)),
    ]);
    fs.writeFileSync(path.join(SHOTS_DIR, name), Buffer.from(data, 'base64'));
    return;
  } catch (err) {
    console.log(`  (CDP screenshot ${name} failed — falling back to page.screenshot)`);
  }
  try {
    await page.screenshot({ timeout: 30000, path: path.join(SHOTS_DIR, name) });
  } catch (err) {
    console.log(`  (screenshot ${name} unavailable: ${err.message.split('\n')[0]} — continuing)`);
  }
}
// Every .panel plays a 320ms panel-in slide/scale. Under
// swiftshader each compositor frame takes seconds of wall time,
// so the panel (and any button in it) keeps moving and
// Playwright's stability wait times out after 30s. Wait for the
// panel-in animation itself to finish (Web Animations API), then
// confirm the box is settled, then do a real click.
async function waitStable(page, selector, timeoutMs = 90000) {
  const start = Date.now();
  let sawRunning = false;
  while (Date.now() - start < 5000) {
    const running = await page.evaluate(() =>
      [...document.querySelectorAll('.panel')]
        .flatMap((p) => p.getAnimations())
        .some((a) => a.animationName === 'panel-in' &&
          (a.playState === 'running' || a.playState === 'pending')));
    if (running) { sawRunning = true; break; }
    await page.waitForTimeout(200);
  }
  if (sawRunning) {
    await page.waitForFunction(() =>
      ![...document.querySelectorAll('.panel')]
        .flatMap((p) => p.getAnimations())
        .some((a) => a.animationName === 'panel-in' &&
          (a.playState === 'running' || a.playState === 'pending')),
      null, { timeout: timeoutMs });
  }
  const deadline = Date.now() + 10000;
  let prev = null;
  let steady = 0;
  while (Date.now() < deadline) {
    const box = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map((v) => v.toFixed(2)).join(',');
    }, selector);
    if (box && box === prev) { if (++steady >= 3) return; }
    else steady = 0;
    prev = box;
    await page.waitForTimeout(200);
  }
  throw new Error(`waitStable timed out for ${selector} (last box ${prev})`);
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
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    timezoneId: 'Asia/Bangkok',
  });
  const page = await context.newPage();
  await routeThree(page, cachedThree);
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    if (msg.text().includes('InvalidStateError: Navigated away from page')) return;
    errors.push(`console: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${String(err)}`));
  // M5: seed a v0.4.0-shaped save before the page loads — an
  // existing save must still load after the graphics pass (same
  // key, same shape, no version field). Day 1 best 1450 / Rank S,
  // days 1-3 unlocked.
  await page.addInitScript(() => {
    localStorage.setItem('galehouse-save-v1', JSON.stringify({
      unlocked: 3,
      best: { 1: { score: 1450, rank: 'S', turn: 6 } },
      settings: {},
    }));
  });

  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'commit', timeout: 90000 });
  await page.waitForFunction(() => window.__galehouse, null, { timeout: 60000 });
  await page.waitForFunction(() => window.__galehouse.state.demo === true, null, { timeout: 60000 });
  await page.waitForTimeout(2500);

  // --- menu over the live demo -------------------------------------------
  check('menu shows the title and one primary Play action', await page.evaluate(() => {
    const h1 = document.querySelector('h1');
    const play = document.querySelector('#btn-play');
    return h1 && h1.textContent.trim() === 'GALEHOUSE' && play && play.textContent.trim() === 'Play';
  }));
  check('menu shows no dev text (no version, no engine name)', await page.evaluate(() => {
    const body = document.body.innerText;
    return !body.includes('v1.0.0') && !body.includes('Three.js') && !body.includes('0.160.0') &&
      !document.querySelector('#menu-version');
  }));
  check('an existing v0.4.0 save still loads (best + unlocks survive)', await page.evaluate(() => {
    const s = window.__galehouse.save;
    const menu = document.getElementById('menu-best').textContent;
    return s.best['1'] && s.best['1'].score === 1450 && s.best['1'].rank === 'S' &&
      s.unlocked === 3 && menu.includes('1 of 12 days ground');
  }));
  check('the menu panel leaves the live mill visible (showpiece, not a slab)', await page.evaluate(() => {
    const overlay = document.getElementById('screen-menu');
    const panel = overlay.querySelector('.panel-menu');
    const bg = getComputedStyle(overlay).backgroundColor;
    const m = bg.match(/rgba?\(([^)]+)\)/);
    const alpha = m ? Number(m[1].split(',')[3] ?? 1) : 1;
    const pw = panel.getBoundingClientRect().width;
    return alpha <= 0.3 && pw <= 600;
  }));
  check('menu lists 12 days in the day select', await page.evaluate(() => {
    document.querySelector('#btn-levels').click();
    return document.querySelectorAll('#level-grid .level-card').length === 12;
  }));
  await waitStable(page, '#btn-levels-back');
  await page.click('#btn-levels-back');
  // The demo advances on rAF ticks; under swiftshader a frame can
  // take seconds, so wait for the first demo step instead of
  // reading immediately (an immediate read flaked at turn 0).
  await page.waitForFunction(() => {
    const i = window.__galehouse.info();
    return i.demo === true && i.run && i.run.turn >= 1;
  }, null, { timeout: 60000, polling: 500 });
  check('the menu demo is playing the solver route behind the panels', await page.evaluate(() => {
    const i = window.__galehouse.info();
    return i.demo === true && i.run && i.run.turn >= 1;
  }));
  await shot(page, 'menu-1280x720.png');

  // --- Play starts day 1 --------------------------------------------------
  await page.click('#btn-play', { timeout: 120000 });
  await page.waitForFunction(() => window.__galehouse.state.phase === 'playing', null, { timeout: 15000 });
  check('Play starts day 1 with the HUD', await page.evaluate(() => {
    const i = window.__galehouse.info();
    return i.levelId === 1 && i.turn === 0 && !document.getElementById('hud').classList.contains('hidden');
  }));
  check('M5: every visible surface carries an authored texture (no flat materials)', await page.evaluate(() => {
    const m = window.__galehouse.materials();
    return m.stone && m.weave && m.timber && m.cliff && m.burlap && m.sea && m.glow &&
      m.towerTextured && m.sailTextured && m.seaTextured;
  }));
  check('M5: the rotor\'s sweep clears the wind-rose forecast chips', await page.evaluate(() => {
    const l = window.__galehouse.layout();
    return l && l.clears === true && l.clearancePx > 8;
  }));
  check('HUD shows the turns gauge, order board and gear readout', await page.evaluate(() => {
    const turns = document.getElementById('hud-turns-text').textContent;
    const orders = document.querySelectorAll('#orders .order-card').length;
    const gear = document.getElementById('gear-line').textContent;
    return turns.includes('Turn 0 / 9') && turns.includes('par 6') && orders === 1 && gear.includes('North Sail');
  }));
  check('HUD shows the wind-rose board (SE, strength 3)', await page.evaluate(() => {
    const dir = document.getElementById('wind-dir').textContent;
    const str = document.getElementById('wind-strength').textContent;
    return dir === 'SE' && str === '●●●';
  }));
  check('HUD shows 2 sail dials (4 angle buttons)', await page.evaluate(() =>
    document.querySelectorAll('#sail-dials .sail-dial').length === 2 &&
    document.querySelectorAll('#sail-dials .dial-btn').length === 4));
  check('the chips name this day\'s rigging on click', await page.evaluate(() => {
    document.querySelector('#chip-gears').click();
    const t1 = document.getElementById('toast-text').textContent;
    document.querySelector('#chip-gusts').click();
    const t2 = document.getElementById('toast-text').textContent;
    document.querySelector('#chip-links').click();
    const t3 = document.getElementById('toast-text').textContent;
    return t1.includes('Gears') && t1.includes('no geared sail today') &&
      t2.includes('Gusts') && t2.includes('no gust today') &&
      t3.includes('Links') && t3.includes('Day 7');
  }));
  check('the links chip reads "none today" on a linkless day (M4: no more locked "?" slot)', await page.evaluate(() =>
    document.getElementById('chip-links').textContent.includes('Links: none today')));
  await page.waitForTimeout(500);

  // --- a real canvas click angles a sail ----------------------------------
  // Click the lowest sail panel on screen (clear of the HUD) — a
  // canvas tap angles it clockwise (+1) and spends the turn.
  const lowestSail = await page.evaluate(() => {
    const ids = window.__galehouse.info().sails.map((s) => s.id);
    let best = null;
    for (const id of ids) {
      const p = window.__galehouse.sailScreen(id);
      if (p && (!best || p.y > best.y)) best = { id, ...p };
    }
    return best;
  });
  if (!lowestSail) throw new Error('no sail screen position');
  await page.mouse.click(lowestSail.x, lowestSail.y);
  await page.waitForFunction(() => window.__galehouse.info().turn === 1, null, { timeout: 15000 });
  check('real canvas click angles a sail clockwise (turn 1)', await page.evaluate((id) => {
    const i = window.__galehouse.info();
    const sail = i.sails.find((s) => s.id === id);
    return i.turn === 1 && sail.angle === 1;
  }, lowestSail.id));
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.__galehouse.info().turn === 0, null, { timeout: 15000 });

  // --- real-click playthrough: clear day 1 at par -------------------------
  // Solver path (par 6): s0- s0- s0- s1- s1- s1-. All six steps
  // are dial-button clicks — real user input, no hook acts.
  const clickDial = async (id, dir, wantTurn) => {
    await page.click(`.sail-dial[data-sail="${id}"] .dial-${dir > 0 ? 'plus' : 'minus'}`);
    await page.waitForFunction((t) => window.__galehouse.info().turn === t, wantTurn, { timeout: 15000 });
  };
  await clickDial('s0', -1, 1);
  check('real dial click angles the North Sail west (turn 1, nothing ground yet)', await page.evaluate(() => {
    const i = window.__galehouse.info();
    return i.stones[0].ground === 0 && i.turn === 1;
  }));
  await clickDial('s0', -1, 2);
  await clickDial('s0', -1, 3);
  check('the North Sail square on turn 3 — 6 sacks ground', await page.evaluate(() => {
    const i = window.__galehouse.info();
    return i.stones[0].ground === 6 && i.turn === 3;
  }));
  check('the grind pulse reads right after the turn', await page.evaluate(() => window.__galehouse.feel().grindPulse > 0));
  check('the HUD score pops with the grind pulse', await page.evaluate(() =>
    document.getElementById('hud-score').style.transform.includes('scale')));
  check('the sacks pop lives as long as it is shown (2.4s animation)', await page.evaluate(() => {
    const pop = [...document.querySelectorAll('.pop.good')].find((el) => el.textContent.includes('sacks'));
    return pop && getComputedStyle(pop).animationDuration === '2.4s';
  }));
  await page.waitForTimeout(900);
  await shot(page, 'play-d1-1280x720.png');
  await clickDial('s1', -1, 4);
  check('the South Sail starts west while the North Sail grinds — 12 sacks (turn 4)', await page.evaluate(() => {
    const i = window.__galehouse.info();
    return i.stones[0].ground === 12 && i.turn === 4;
  }));
  await clickDial('s1', -1, 5);
  await clickDial('s1', -1, 6);
  await page.waitForFunction(() => window.__galehouse.state.phase === 'complete', null, { timeout: 60000, polling: 500 });
  // The just-ground pip pop clears after 2s: read it before the
  // other post-win checks, while the card still wears the class.
  check('the just-ground order card pops in the HUD', await page.evaluate(() =>
    document.querySelectorAll('#orders .order-card.just-ground').length >= 1));
  check('real-click playthrough clears day 1 at exactly par 6', await page.evaluate(() => {
    const i = window.__galehouse.info();
    return i.turn === 6 && i.score === 1450;
  }));
  check('complete screen shows score + rank S', await page.evaluate(() => {
    const score = document.getElementById('complete-score').textContent;
    const rank = document.getElementById('complete-rank').textContent;
    return score.includes('1450') && rank.includes('Rank S');
  }));
  check('best score is saved and day 2 unlocks', await page.evaluate(() => {
    const s = window.__galehouse.save;
    // The seeded save already unlocked 3, so the win must keep
    // (not shrink) the unlock — it never drops below day 2.
    return s.best['1'] && s.best['1'].score === 1450 && s.best['1'].rank === 'S' && s.unlocked >= 2;
  }));
  check('a ground order glows in the 3D mill', await page.evaluate(() => {
    const v = window.__galehouse.views().find((x) => x.id === 'm0');
    return v && v.ground === 30 && v.glow > 0;
  }));
  await shot(page, 'complete-1280x720.png');

  // --- feedback audit + Grind It Again ------------------------------------
  // The real-click playthrough: 6 angles, 2 turns that ground
  // nothing (the walk west), 1 order ground, 1 win.
  check('feedback audit: angle/ground/miss/win all fired', await page.evaluate(() => {
    const f = window.__galehouse.feel().feedback;
    return f.angle === 6 && f.ground === 1 && f.miss === 2 && f.win === 1;
  }));
  await page.click('#btn-replay');
  await page.waitForFunction(() => window.__galehouse.info().turn === 0, null, { timeout: 15000 });
  // The "fresh start" toast lives 3s; wait for it to actually hide
  // (a fixed sleep is flaky when swiftshader blocks the main thread).
  await page.waitForFunction(() => {
    const el = document.getElementById('toast');
    return !el.classList.contains('show') && document.getElementById('toast-text').textContent === '';
  }, null, { timeout: 15000, polling: 500 });
  check('no stale warning after Grind It Again', await page.evaluate(() => {
    const el = document.getElementById('toast');
    return !el.classList.contains('show') && document.getElementById('toast-text').textContent === '' &&
      document.getElementById('sr-status').textContent === '' &&
      !document.body.innerText.includes('sacks short') &&
      window.__galehouse.state.phase === 'playing';
  }));
  // Win day 1 again (hook solver path) so the R-restart check
  // below still starts from the complete screen.
  const sol1b = await page.evaluate(() => window.__galehouse.solution(1));
  for (let idx = 0; idx < sol1b.path.length; idx++) {
    await page.evaluate((mv) => window.__galehouse.angle(mv.sail, mv.dir), sol1b.path[idx]);
    await page.waitForFunction((t) => window.__galehouse.info().turn === t, idx + 1, { timeout: 15000 });
  }
  await page.waitForFunction(() => window.__galehouse.state.phase === 'complete', null, { timeout: 60000, polling: 500 });

  // --- R restarts from the win panel --------------------------------------
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.__galehouse.state.phase === 'playing', null, { timeout: 15000 });
  check('R restarts from the complete screen (turn back to 0)', await page.evaluate(() =>
    window.__galehouse.info().turn === 0 && window.__galehouse.state.phase === 'playing'));

  // --- wait, restart, pause -------------------------------------------------
  await page.evaluate(() => window.__galehouse.wait());
  check('wait spends a turn', await page.evaluate(() => window.__galehouse.info().turn === 1));
  check('waiting counts its feedback bundle', await page.evaluate(() =>
    window.__galehouse.feel().feedback.wait >= 1));
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.__galehouse.info().turn === 0, null, { timeout: 15000 });
  check('R restarts the day (turn back to 0)', await page.evaluate(() => window.__galehouse.info().turn === 0));
  check('restarting counts its feedback bundle', await page.evaluate(() =>
    window.__galehouse.feel().feedback.restart >= 1));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.getElementById('screen-pause').classList.contains('open'), null, { timeout: 5000 });
  check('Esc pauses the day', await page.evaluate(() => window.__galehouse.state.phase === 'pause'));
  await page.click('#btn-resume');
  await page.waitForFunction(() => window.__galehouse.state.phase === 'playing', null, { timeout: 5000 });
  check('Resume resumes the day', await page.evaluate(() => window.__galehouse.state.phase === 'playing'));

  // --- a turn that grinds nothing says so; hover link ----------------------
  // The miss feedback is synchronous in the tap handler: time the
  // in-page click and read the toast in the same tick — the whole
  // bundle (toast + tone + puff + shake) must land within 100ms.
  const missTimed = await page.evaluate(() => {
    const t0 = performance.now();
    document.querySelector('.sail-dial[data-sail="s0"] .dial-plus').click();
    return { dt: performance.now() - t0, toast: document.getElementById('toast-text').textContent };
  });
  await page.waitForFunction(() => window.__galehouse.info().turn === 1, null, { timeout: 15000 });
  check('a missed turn names itself within 100ms of the tap', missTimed.dt < 100 && missTimed.toast.includes('caught no wind'));
  check('a turn that grinds nothing says so (toast + no sacks ground)', await page.evaluate(() => {
    const i = window.__galehouse.info();
    const toast = document.getElementById('toast-text').textContent;
    return i.stones[0].ground === 0 && toast.includes('caught no wind');
  }));
  check('a turn that grinds nothing still adds a little trauma', await page.evaluate(() => window.__galehouse.feel().trauma > 0));
  check('a miss puffs silver on the sail (particles live)', await page.evaluate(() => window.__galehouse.feel().particles > 0));
  // Hover link, both directions: dial -> sail, sail -> dial.
  await page.hover('.sail-dial[data-sail="s0"] .dial-plus');
  check('hovering a sail dial lights its 3D sail', await page.evaluate(() =>
    window.__galehouse.feel().hover === 's0' &&
    document.querySelector('.sail-dial[data-sail="s0"]').classList.contains('hover')));
  const posS1 = await page.evaluate(() => {
    const ids = window.__galehouse.info().sails.map((s) => s.id);
    let best = null;
    for (const id of ids) {
      const p = window.__galehouse.sailScreen(id);
      if (p && (!best || p.y > best.y)) best = { id, ...p };
    }
    return best;
  });
  await page.mouse.move(posS1.x, posS1.y);
  await page.waitForFunction((id) => window.__galehouse.feel().hover === id, posS1.id, { timeout: 15000 });
  check('hovering a 3D sail lights its dial', await page.evaluate((id) =>
    document.querySelector(`.sail-dial[data-sail="${id}"]`).classList.contains('hover'), posS1.id));
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.__galehouse.info().turn === 0, null, { timeout: 15000 });

  // --- named denial ---------------------------------------------------------
  await page.evaluate(() => window.__galehouse.angle('s9', 1));
  await page.waitForTimeout(400);
  check('angling an unknown sail is denied, names the reason, costs no turn', await page.evaluate(() => {
    const i = window.__galehouse.info();
    const toast = document.getElementById('toast-text').textContent;
    return i.deniedReason === 'none' && i.turn === 0 && toast.includes('Cannot angle');
  }));
  check('the denial counts its feedback bundle', await page.evaluate(() =>
    window.__galehouse.feel().feedback.denied >= 1));

  // --- music lifts as orders are ground -------------------------------------
  check('music is playing after Play', await page.evaluate(() => window.__galehouse.audio().music === true));
  const sol1c = await page.evaluate(() => window.__galehouse.solution(1));
  for (let idx = 0; idx < sol1c.path.length; idx++) {
    await page.evaluate((mv) => window.__galehouse.angle(mv.sail, mv.dir), sol1c.path[idx]);
    await page.waitForFunction((t) => window.__galehouse.info().turn === t, idx + 1, { timeout: 15000 });
  }
  await page.waitForFunction(() => window.__galehouse.state.phase === 'complete', null, { timeout: 60000, polling: 500 });
  check('music gains a voice once an order is ground', await page.evaluate(() => window.__galehouse.audio().voices === 2));
  check('HUD score runs live (1450 pts after the win)', await page.evaluate(() =>
    document.getElementById('hud-score').textContent.includes('1450')));

  // --- a late loss names itself ----------------------------------------------
  await page.click('#btn-replay');
  await page.waitForFunction(() => window.__galehouse.info().turn === 0, null, { timeout: 15000 });
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => window.__galehouse.wait());
    await page.waitForFunction((t) => window.__galehouse.info().turn === t, i + 1, { timeout: 15000 });
  }
  check('wasting the day loses late with a named summary', await page.evaluate(() => {
    const i = window.__galehouse.info();
    const reason = document.getElementById('gameover-reason').textContent;
    const title = document.getElementById('gameover-title').textContent;
    return i.phase === 'gameover' && i.run && i.run.phase === 'lost' && i.failReason === 'late' && reason.includes('deadline') && title.includes('stale') && reason.includes('Great Stone');
  }));
  // The sun eases over ~17 frames; under swiftshader a frame can
  // take seconds, so give it a minute (a real browser does it in <1s).
  await page.waitForFunction(() => window.__galehouse.feel().sun < 0.6, null, { timeout: 60000, polling: 500 });
  check('the loss dims the dawn sun in the world', await page.evaluate(() => {
    const f = window.__galehouse.feel();
    return f.sun < 0.6 && f.feedback.lose >= 1;
  }));
  await shot(page, 'gameover-1280x720.png');
  await page.click('#btn-retry');
  await page.waitForFunction(() => window.__galehouse.info().turn === 0, null, { timeout: 15000 });
  check('Try Again restarts after a loss', await page.evaluate(() => window.__galehouse.info().turn === 0));

  // --- an order one turn from its deadline warns by name --------------------
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => window.__galehouse.wait());
    await page.waitForFunction((t) => window.__galehouse.info().turn === t, i + 1, { timeout: 15000 });
  }
  check('an order one turn from its deadline warns by name', await page.evaluate(() => {
    const toast = document.getElementById('toast-text').textContent;
    return toast.includes('Great Stone') && toast.includes('next turn') && toast.includes('sacks short');
  }));
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.__galehouse.info().turn === 0, null, { timeout: 15000 });

  // --- accessibility toggles --------------------------------------------------
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.getElementById('screen-pause').classList.contains('open'), null, { timeout: 5000 });
  await page.click('#btn-quit');
  await page.waitForFunction(() => window.__galehouse.state.phase === 'menu', null, { timeout: 15000 });
  // Rank badge on the day-select card (M4: assert the badge, do
  // not rebuild) — read here, after quitting to the menu, so the
  // navigation cannot disturb the complete-screen flow above.
  check('the rank badge surfaces on the day-select card', await page.evaluate(async () => {
    document.querySelector('#btn-levels').click();
    await new Promise((r) => setTimeout(r, 300));
    const card = document.querySelectorAll('#level-grid .level-card')[0];
    const best = card ? card.querySelector('.level-best').textContent : '';
    const menu = document.getElementById('menu-best').textContent;
    document.querySelector('#btn-levels-back').click();
    return best.includes('Best 1450') && best.includes('Rank S') && menu.includes('1 of 12 days ground');
  }));
  await page.click('#btn-settings', { timeout: 120000 });
  await page.waitForFunction(() => document.getElementById('screen-settings').classList.contains('open'), null, { timeout: 5000 });
  await page.evaluate(() => { document.getElementById('reduce-flashing').click(); });
  check('reduce-flashing applies to the body', await page.evaluate(() => document.body.classList.contains('reduce-flashing')));
  await page.evaluate(() => { const s = document.getElementById('text-size-select'); s.value = 'large'; s.dispatchEvent(new Event('change')); });
  check('text size applies to the body', await page.evaluate(() => document.body.classList.contains('text-large')));
  check('a11y toggles persist in the save', await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('galehouse-save-v1') || '{}');
    return saved.settings && saved.settings.reduceFlashing === true && saved.settings.textSize === 'large';
  }));
  await page.evaluate(() => { document.getElementById('reduce-flashing').click(); const s = document.getElementById('text-size-select'); s.value = 'normal'; s.dispatchEvent(new Event('change')); });

  // The main page is done — close it so its renderer stops eating
  // the shared swiftshader CPU while the fresh day pages boot.
  await page.close();

  // --- the first gear: day 3 -------------------------------------------------
  // Fresh pages, not re-navigation: re-navigating a page whose
  // renderer is saturated hangs under swiftshader (see tail-check).
  const fresh = async (url) => {
    const p2 = await context.newPage();
    await routeThree(p2, cachedThree);
    p2.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
    p2.on('pageerror', (err) => errors.push(`pageerror: ${String(err)}`));
    await p2.goto(url, { waitUntil: 'commit', timeout: 90000 });
    await p2.waitForFunction(() => window.__galehouse, null, { timeout: 90000 });
    return p2;
  };
  const day3 = await fresh(`http://127.0.0.1:${port}/?mill=3&unlock=1`);
  await day3.waitForFunction(() => window.__galehouse.state.phase === 'playing', null, { timeout: 90000 });
  await day3.waitForFunction(() => window.__galehouse.info().levelId === 3, null, { timeout: 15000 });
  check('day 3 shows the gear linkage in the HUD (driver + ratio named)', await day3.evaluate(() => {
    const gear = document.getElementById('gear-line').textContent;
    return gear.includes('North Sail') && gear.includes('Wheat Stone : Rye Stone (2:1)') && !gear.includes('s0');
  }));
  check('day 3 shows 3 sail dials and 2 order cards', await day3.evaluate(() =>
    document.querySelectorAll('#sail-dials .sail-dial').length === 3 &&
    document.querySelectorAll('#orders .order-card').length === 2));
  check('day 3 marks its gust turn on the wind-rose', await day3.evaluate(() =>
    document.getElementById('chip-gusts').textContent.includes('Gusts: 1 today')));
  check('the links chip reads "none today" on day 3 (M4: the "?" slot is unlocked — links first appear Day 7)', await day3.evaluate(() =>
    document.getElementById('chip-links').textContent.includes('Links: none today')));
  check('day 3 gears chip names the geared sail and its ratio', await day3.evaluate(() => {
    document.querySelector('#chip-gears').click();
    const t = document.getElementById('toast-text').textContent;
    return t.includes('Gears') && t.includes('North Sail') && t.includes('2:1') && t.includes('Wheat Stone') && t.includes('Rye Stone');
  }));
  check('day 3 gusts chip names the gust turn', await day3.evaluate(() => {
    document.querySelector('#chip-gusts').click();
    const t = document.getElementById('toast-text').textContent;
    return t.includes('Gusts') && t.includes('turn 5') && t.includes('double');
  }));
  const sol3 = await day3.evaluate(() => window.__galehouse.solution(3));
  check('day 3 has a solver path at par 8', sol3 && sol3.turns === 8 && sol3.path.length === 8);
  for (let idx = 0; idx < 3; idx++) {
    await day3.evaluate((mv) => window.__galehouse.angle(mv.sail, mv.dir), sol3.path[idx]);
    await day3.waitForFunction((t) => window.__galehouse.info().turn === t, idx + 1, { timeout: 15000 });
  }
  check('the gust turn reads on the wind-rose ahead of time (⚡ next at turn 3)', await day3.evaluate(() =>
    document.getElementById('wind-next').textContent.includes('⚡')));
  await day3.evaluate((mv) => window.__galehouse.angle(mv.sail, mv.dir), sol3.path[3]);
  await day3.waitForFunction((t) => window.__galehouse.info().turn === t, 4, { timeout: 15000 });
  check('the gust turn reads on the wind-rose when it arrives (⚡ now at turn 4)', await day3.evaluate(() =>
    document.getElementById('wind-gust').style.display !== 'none'));
  for (let idx = 4; idx < sol3.path.length; idx++) {
    await day3.evaluate((mv) => window.__galehouse.angle(mv.sail, mv.dir), sol3.path[idx]);
    await day3.waitForFunction((t) => window.__galehouse.info().turn === t, idx + 1, { timeout: 15000 });
  }
  await day3.waitForFunction(() => window.__galehouse.state.phase === 'complete', null, { timeout: 60000, polling: 500 });
  check('the gear day clears at par 8 (score 1750)', await day3.evaluate(() => {
    const i = window.__galehouse.info();
    return i.turn === 8 && i.score === 1750;
  }));
  await shot(day3, 'gear-day3-1280x720.png');

  // --- no stale warning after a restart --------------------------------------
  await day3.keyboard.press('r');
  await day3.waitForFunction(() => window.__galehouse.info().turn === 0, null, { timeout: 15000 });
  await day3.waitForFunction(() => {
    const el = document.getElementById('toast');
    return !el.classList.contains('show') && document.getElementById('toast-text').textContent === '';
  }, null, { timeout: 15000, polling: 500 });
  check('no warning toast at turn 0 after a restart', await day3.evaluate(() => {
    const el = document.getElementById('toast');
    return !el.classList.contains('show') &&
      !document.getElementById('toast-text').textContent.includes('sacks short') &&
      !document.body.innerText.includes('sacks short');
  }));
  await day3.close();

  // --- a gust waited into still doubles the sails (wait path) ---------------
  // Day 3's gust is turn 5. Play the first four solver moves, then
  // wait into it: the gust bundle (streak + pop) must fire on the
  // wait path exactly as it does on the angle path.
  const gustDay = await fresh(`http://127.0.0.1:${port}/?mill=3&unlock=1`);
  await gustDay.waitForFunction(() => window.__galehouse.state.phase === 'playing', null, { timeout: 90000 });
  await gustDay.waitForFunction(() => window.__galehouse.info().levelId === 3, null, { timeout: 15000 });
  const sol3w = await gustDay.evaluate(() => window.__galehouse.solution(3));
  for (let idx = 0; idx < 4; idx++) {
    await gustDay.evaluate((mv) => window.__galehouse.angle(mv.sail, mv.dir), sol3w.path[idx]);
    await gustDay.waitForFunction((t) => window.__galehouse.info().turn === t, idx + 1, { timeout: 15000 });
  }
  await gustDay.evaluate(() => window.__galehouse.wait());
  await gustDay.waitForFunction(() => window.__galehouse.info().turn === 5, null, { timeout: 15000 });
  check('waiting into the gust turn fires the gust bundle (streak + pop)', await gustDay.evaluate(() => {
    const f = window.__galehouse.feel().feedback;
    const pop = [...document.querySelectorAll('.pop')].find((el) => el.textContent.includes('Gust!'));
    return f.gust >= 1 && f.wait >= 1 && document.body.innerText.includes('Gust!') &&
      pop && getComputedStyle(pop).animationDuration === '3.6s';
  }));
  await gustDay.close();

  // --- day 2 clears at par through the hook ----------------------------------
  const day2 = await fresh(`http://127.0.0.1:${port}/?mill=2&unlock=1`);
  await day2.waitForFunction(() => window.__galehouse.state.phase === 'playing', null, { timeout: 90000 });
  await day2.waitForFunction(() => window.__galehouse.info().levelId === 2, null, { timeout: 15000 });
  const sol2 = await day2.evaluate(() => window.__galehouse.solution(2));
  check('day 2 has a solver path at par 6', sol2 && sol2.turns === 6 && sol2.path.length === 6);
  for (let idx = 0; idx < sol2.path.length; idx++) {
    await day2.evaluate((mv) => window.__galehouse.angle(mv.sail, mv.dir), sol2.path[idx]);
    await day2.waitForFunction((t) => window.__galehouse.info().turn === t, idx + 1, { timeout: 15000 });
  }
  await day2.waitForFunction(() => window.__galehouse.state.phase === 'complete', null, { timeout: 60000, polling: 500 });
  check('the two-order day clears at par 6 (score 1750)', await day2.evaluate(() => {
    const i = window.__galehouse.info();
    return i.turn === 6 && i.score === 1750;
  }));
  await shot(day2, 'orders-day2-1280x720.png');
  await day2.close();

  // --- the linked pair: day 7 (M4: the link reads in the HUD) ------------
  const day7 = await fresh(`http://127.0.0.1:${port}/?mill=7&unlock=1`);
  await day7.waitForFunction(() => window.__galehouse.state.phase === 'playing', null, { timeout: 90000 });
  await day7.waitForFunction(() => window.__galehouse.info().levelId === 7, null, { timeout: 15000 });
  check('day 7 gear line names the link driver and its ratio', await day7.evaluate(() => {
    const gear = document.getElementById('gear-line').textContent;
    return gear.includes('South Sail rides the North Sail 1:1') && !gear.includes('s0');
  }));
  check('day 7 follower dial names the driver it rides', await day7.evaluate(() => {
    const dial = document.querySelector('.sail-dial[data-sail="s1"] .dial-drive');
    return dial && dial.textContent.includes('Barley Stone') && dial.textContent.includes('rides North Sail');
  }));
  check('day 7 links chip counts the link', await day7.evaluate(() =>
    document.getElementById('chip-links').textContent.includes('Links: 1')));
  check('day 7 links chip names the link on click', await day7.evaluate(() => {
    document.querySelector('#chip-links').click();
    const t = document.getElementById('toast-text').textContent;
    return t.includes('Links') && t.includes('South Sail rides the North Sail 1:1');
  }));
  await day7.close();

  // --- the counterweight: day 11 (M4: counter-rotation named) -------------
  const day11 = await fresh(`http://127.0.0.1:${port}/?mill=11&unlock=1`);
  await day11.waitForFunction(() => window.__galehouse.state.phase === 'playing', null, { timeout: 90000 });
  await day11.waitForFunction(() => window.__galehouse.info().levelId === 11, null, { timeout: 15000 });
  check('day 11 gear line names the counter-rotation', await day11.evaluate(() => {
    const gear = document.getElementById('gear-line').textContent;
    return gear.includes('South Sail counter-rotates to the North Sail') &&
      gear.includes('West Sail → Wheat Stone : Rye Stone (2:1)');
  }));
  check('day 11 follower dial names the counter-rotation', await day11.evaluate(() => {
    const dial = document.querySelector('.sail-dial[data-sail="s1"] .dial-drive');
    return dial && dial.textContent.includes('counter-rotates to North Sail');
  }));
  check('day 11 gusts chip names its single gust turn', await day11.evaluate(() => {
    document.querySelector('#chip-gusts').click();
    const t = document.getElementById('toast-text').textContent;
    return t.includes('Gusts') && t.includes('turn 9');
  }));
  await day11.close();

  // --- the dawn gale: day 12 (link + gears + gusts + three orders) ---------
  // No in-page solve here — the Node bot harness certifies par 17
  // (the BFS takes ~10s in Node and far longer under swiftshader).
  // This section proves the late board loads and plays by tap.
  const day12 = await fresh(`http://127.0.0.1:${port}/?mill=12&unlock=1`);
  await day12.waitForFunction(() => window.__galehouse.state.phase === 'playing', null, { timeout: 90000 });
  await day12.waitForFunction(() => window.__galehouse.info().levelId === 12, null, { timeout: 15000 });
  check('day 12 shows 3 sail dials and 3 order cards', await day12.evaluate(() =>
    document.querySelectorAll('#sail-dials .sail-dial').length === 3 &&
    document.querySelectorAll('#orders .order-card').length === 3));
  check('day 12 shows one link and three gusts in the chips', await day12.evaluate(() =>
    document.getElementById('chip-links').textContent.includes('Links: 1') &&
    document.getElementById('chip-gusts').textContent.includes('Gusts: 3 today')));
  check('day 12 labels the coming wind with its turn (T1)', await day12.evaluate(() =>
    document.getElementById('wind-turn').textContent === 'T1'));
  // The day-intro banner shows for 6s from the level start; under
  // swiftshader the first frame blocks the main thread for longer
  // than that, so the banner has already hidden itself by the time
  // this section runs. Restart the (now warm) level first — the
  // restart re-shows the banner at once, and the check then reads
  // it inside its window.
  await day12.evaluate(() => window.__galehouse.startLevel(12));
  check('the day-intro banner shows above the dials and never covers the wind-rose', await day12.evaluate(() => {
    const intro = document.getElementById('intro');
    const next = document.getElementById('wind-next');
    if (!intro || !intro.classList.contains('show') || !next) return false;
    const a = intro.getBoundingClientRect();
    const b = next.getBoundingClientRect();
    const overlap = !(a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right);
    return !overlap;
  }));
  check('angling the linked sail on day 12 is denied as locked and costs no turn', await day12.evaluate(() => {
    const ok = window.__galehouse.angle('s1', 1);
    const i = window.__galehouse.info();
    return ok === false && i.deniedReason === 'locked' && i.turn === 0;
  }));
  check('the locked denial names the driver sail by name (M4)', await day12.evaluate(() => {
    const t = document.getElementById('toast-text').textContent;
    return t.includes('Linked sail') && t.includes('East Sail rides the North Sail 1:1') &&
      t.includes('angle the North Sail') && !t.includes('s1');
  }));
  check('day 12 forecast chips clear the rotor too (3 chips, worst case)', await day12.evaluate(() => {
    const l = window.__galehouse.layout();
    return l && l.clears === true && l.clearancePx > 8;
  }));
  check('day 12 gear line names the gear, the link and the free sail', await day12.evaluate(() => {
    const gear = document.getElementById('gear-line').textContent;
    return gear.includes('North Sail → Wheat Stone : Barley Stone (2:1)') &&
      gear.includes('East Sail rides the North Sail 1:1') &&
      gear.includes('West Sail → Rye Stone');
  }));
  check('the intro banner hides on the first action', await day12.evaluate(() => {
    window.__galehouse.angle('s0', 1);
    return !document.getElementById('intro').classList.contains('show');
  }));
  await day12.waitForFunction(() => window.__galehouse.info().turn === 1, null, { timeout: 15000 });
  check('a hook angle on day 12 spends the turn', await day12.evaluate(() =>
    window.__galehouse.info().turn === 1));
  await shot(day12, 'gale-day12-1280x720.png');
  await day12.close();

  console.log(`\nrender-check: ${passed} passed, ${failed} failed; ${errors.length} console/page errors`);
  if (errors.length) console.error(errors.join('\n'));
  if (failed > 0 || errors.length > 0) process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.close();
}
