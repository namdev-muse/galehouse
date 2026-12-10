// Galehouse v1.0.0 — a 3D windmill-sail puzzle (Three.js).
//
// A stone windmill on a sea cliff at dawn. Four cream canvas
// sails turn on the rotor; each turn the player angles ONE sail
// one notch clockwise or counter-clockwise. The wind blows after
// every action and the sails catch it by alignment — square-on
// full, 45 degrees half, 90 degrees or behind nothing — and the
// caught wind grinds the grain fed to the millstones. Every
// order must reach its quota before its deadline, inside the
// turn budget. The sim lives in physics.js (pure,
// deterministic); this file is the shell: scene, menu, HUD,
// juice, audio, and the public test hook.
//
// No oracle: no suggested sail, no preview of uncommitted
// angles. Denied angles cost nothing and always name the
// reason. Waiting is a real turn — the wind still blows.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  VERSION, LEVELS, NOTCHES, DIRS, levelById, startRun, act, solve, rankFor,
  ordersDone, windAt, gustAt, notchDiff, alignFactor, angleableSails,
  linkedFollowers, countGears, countGusts, countLinks,
  gearLineFor, linkPhrase, linkShort, gustTurns,
} from './physics.js?v=1.0.0';

const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------------ save
const SAVE_KEY = 'galehouse-save-v1';
let save;
try {
  save = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null') || null;
} catch { save = null; }
if (!save || typeof save !== 'object') {
  save = { unlocked: 1, best: {}, settings: {} };
}
save.settings = {
  volume: 80, shake: 100, music: true, sfx: true,
  reduceFlashing: false, textSize: 'normal', contrast: false,
  ...save.settings,
};
function persistSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ }
}
const settings = save.settings;

const params = new URLSearchParams(location.search);
const urlMill = Number(params.get('mill') || 0);
const urlUnlock = params.get('unlock') === '1';
if (urlUnlock) save.unlocked = LEVELS.length;

// ------------------------------------------------------------------ state
const state = {
  phase: 'menu', // 'menu' | 'playing' | 'complete' | 'gameover' | 'pause'
  screenStack: ['menu'],
  levelId: 1,
  run: null,
  runTime: 0,
  demo: false,
  demoLevel: 1,
  demoPath: [],
  demoIndex: 0,
  demoNextAt: 0,
  autopilot: false,
  autoPath: [],
  autoIndex: 0,
  autoNextAt: 0,
  trauma: 0,
  hitStopUntil: 0,
  paused: false,
  lastDenialAt: 0,
  grindPulse: 0, // bright pulse on newly ground orders (0..1)
  gatherT: 0,
  hoverSailId: null, // sail highlighted by button hover or canvas hover
  warnedDeadlines: new Set(), // stone ids already warned at due<=1
  warnedLastTurn: false, // the one-turn-left warning fired this run
  warningStone: null, // stone id the current deadline toast names
  // Feedback audit: every event counts its bundle, so the render
  // check can assert each event actually fired its feedback
  // instead of trusting that the code path exists.
  feedback: { angle: 0, ground: 0, denied: 0, miss: 0, gust: 0, wait: 0, restart: 0, win: 0, lose: 0 },
  pulsingPips: new Set(), // stone ids whose HUD pip pops this paint
  sunLevel: 1, // dawn-sun brightness 0..1 (dims on a loss, restored on restart)
  sunTarget: 1,
  pointerX: -1, // last canvas pointer position (for hover raycast)
  pointerY: -1,
  pointerDirty: false,
  rotorSpin: 0, // idle rotor rotation (radians)
  rotorSpeed: 0.12, // radians per second at rest
  rotorTarget: 0.12,
  gustAnim: null, // { t, dur } while a gust streak sweeps the sky
};

// The rotor: notch n sits at angle n * 45 degrees (0 = north).
// A sail panel's pitch around its spar shows its notch: the
// panel rotates with the sail, so the player reads the angle
// from the canvas itself as well as from the dial.
const STEP_ANGLE = (Math.PI * 2) / NOTCHES;
function notchToPitch(notch) {
  return notch * STEP_ANGLE;
}

const DENIED_TEXT = {
  locked: 'That sail is linked to another — angle its driver and it follows.',
  none: 'That angle cannot be made.',
};
const DENIED_TITLE = {
  locked: 'Linked sail',
  none: 'Cannot angle',
};

// ------------------------------------------------------------------ audio
let audioCtx = null;
let masterGain = null;
let musicOn = settings.music !== false;
let sfxOn = settings.sfx !== false;
let musicTimer = null;
let musicBeat = 0;
let musicPlaying = false;

function ensureAudio() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return;
  }
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = settings.volume / 100 * 0.9;
    masterGain.connect(audioCtx.destination);
  } catch { audioCtx = null; }
}

// A struck tone with warm partials — wood and brass, not a sine
// blip. Used for the grind chime and the win fanfare.
function chime(freq, vol = 0.4, when = 0) {
  if (!audioCtx || !sfxOn) return;
  const t0 = audioCtx.currentTime + when;
  const partials = [
    [1.0, 1.0, 2.2], [2.0, 0.35, 1.2], [3.01, 0.18, 0.7], [4.16, 0.08, 0.4],
  ];
  for (const [mult, amp, decay] of partials) {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = freq * mult;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol * amp, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
    o.connect(g);
    g.connect(masterGain);
    o.start(t0);
    o.stop(t0 + decay + 0.1);
  }
}

function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
  if (!audioCtx || !sfxOn) return;
  const t0 = audioCtx.currentTime + delay;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(masterGain);
  o.start(t0);
  o.stop(t0 + dur + 0.1);
}

// The mill's creak: a low wooden groan that slides down as the
// sail settles into its notch.
function creak() {
  tone(140, 0.22, 'sawtooth', 0.06, 90);
  tone(95, 0.18, 'triangle', 0.08, 70, 0.02);
}

// The grind: a short burst of filtered noise, like stone on
// grain — louder when more sacks are ground.
function grind(amount) {
  if (!audioCtx || !sfxOn) return;
  const t0 = audioCtx.currentTime;
  const dur = 0.28;
  const buffer = audioCtx.createBuffer(1, audioCtx.sampleRate * dur, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = audioCtx.createBufferSource();
  src.buffer = buffer;
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 900;
  filter.Q.value = 0.8;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(Math.min(0.25, 0.06 + amount * 0.02), t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(masterGain);
  src.start(t0);
}

const SAIL_FREQ = [329.63, 392.0, 440.0, 493.88];
const SFX = {
  click() { tone(660, 0.06, 'sine', 0.15); },
  angle(idx) { creak(); chime(SAIL_FREQ[idx % SAIL_FREQ.length], 0.22, 0.05); },
  denied() { tone(160, 0.16, 'square', 0.08, 110); },
  miss() { tone(220, 0.3, 'sine', 0.1, 165); },
  ground() { chime(523.25, 0.3); chime(659.25, 0.22, 0.08); },
  gust() { tone(880, 0.4, 'sine', 0.12, 1320); },
  win() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => chime(f, 0.3, i * 0.12));
  },
  lose() { tone(330, 0.5, 'sine', 0.14, 220); tone(220, 0.6, 'sine', 0.1, 147, 0.15); },
  // The stale sting: two low, detuned tones — a deadline missed
  // sounds different from a day simply run out.
  stale() { tone(196, 0.5, 'sawtooth', 0.07, 185); tone(185, 0.55, 'sawtooth', 0.06, 174, 0.06); },
  // The fresh-start chime: a soft rising pair for a restart.
  restart() { chime(392.0, 0.2); chime(523.25, 0.18, 0.07); },
  gear() { tone(120, 0.12, 'square', 0.06, 90); },
};

// Generative dawn music: a slow pentatonic figure over a warm
// pad — the miller's morning, not a loop. Gains a voice as the
// day goes on (more orders ground → more voices).
const MUSIC_SCALE = [329.63, 392.0, 440.0, 493.88, 587.33, 659.25];
function musicVoices() {
  const done = state.run ? ordersDone(state.run) : 0;
  return 1 + Math.min(2, done);
}
function musicTick() {
  if (!audioCtx || !musicOn || state.phase === 'menu') return;
  const beat = musicBeat++;
  const voices = musicVoices();
  if (beat % 2 === 0) {
    const f = MUSIC_SCALE[Math.floor(Math.random() * MUSIC_SCALE.length)];
    tone(f, 1.6, 'sine', 0.05);
  }
  if (voices >= 2 && beat % 4 === 1) {
    tone(MUSIC_SCALE[0] / 2, 2.4, 'triangle', 0.04);
  }
  if (voices >= 3 && beat % 8 === 5) {
    tone(MUSIC_SCALE[3], 1.2, 'sine', 0.04);
  }
}
function startMusic() {
  if (musicPlaying || !musicOn) return;
  ensureAudio();
  if (!audioCtx) return;
  musicPlaying = true;
  musicTimer = setInterval(musicTick, 420);
}
function stopMusic() {
  musicPlaying = false;
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
}
function audioInfo() {
  return {
    music: musicOn, sfx: sfxOn, playing: musicPlaying,
    volume: settings.volume, ctx: audioCtx ? audioCtx.state : 'none',
    voices: musicVoices(),
  };
}

// ------------------------------------------------------------------ three
let renderer = null;
let scene = null;
let camera = null;
let composer = null;
let bloomPass = null;
let camBaseY = 8; // frameCamera keeps these in sync with the camera base
let camBaseLookY = 5.5;
let sunLight = null;
let sunMesh = null;
let sunGlowRef = null; // M5: the dawn-sun glow sprite
let seaMesh = null;
let waveRidges = []; // M5: drifting white-capped wave ridges
let rotorGroup = null;
let sailViews = []; // { sail, group, panel, spar, turnFlash }
let stoneViews = []; // { stone, group, disc, glow }
let sackGroup = null;
let sackViews = [];
let gustStreak = null;
let cloudGroup = null;
let boardGroup = null; // the 3D scene root for the current level

function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  draw(c.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function skyTexture() {
  return canvasTexture(512, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, '#6f9cc4'); // pale dawn blue, high
    g.addColorStop(0.42, '#a8c8dd');
    g.addColorStop(0.62, '#e8cf9e'); // warm horizon gold
    g.addColorStop(0.78, '#f0b98a'); // dawn rose where the sun climbs
    g.addColorStop(1, '#f2c979');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    // faint dawn clouds
    ctx.fillStyle = 'rgba(255,244,220,0.35)';
    for (let i = 0; i < 14; i++) {
      const y = 60 + Math.random() * 220;
      const x = Math.random() * s;
      const w = 60 + Math.random() * 140;
      ctx.beginPath();
      ctx.ellipse(x, y, w, 8 + Math.random() * 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

// ------------------------------------------------------------------ M5: procedural textures
// The M4 scorecard's weakest category was materials (1): flat
// colors throughout. Every visible surface now carries a
// canvas-authored texture — stone courses, canvas weave, timber
// grain, cliff strata, burlap, sea streaks — so the mill reads as
// built, not extruded. Textures are generated once and shared;
// the sim never touches them (visuals only, no Math.random in
// physics.js).
function stoneTexture() {
  // Coursed slate stone: staggered blocks with mortar lines and
  // per-stone brightness variation, so the tower reads as masonry.
  return canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#5a5e63'; // mortar
    ctx.fillRect(0, 0, s, s);
    const rows = 8;
    const rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * 42;
      for (let x = -1; x < 7; x++) {
        const w = 78 + Math.random() * 26;
        const shade = 118 + Math.floor(Math.random() * 34);
        ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 10})`;
        ctx.fillRect(x * 86 + off + 2, r * rh + 2, Math.min(w, 86) - 4, rh - 4);
        // a darker foot on each stone, so the courses read in profile
        ctx.fillStyle = 'rgba(0,0,0,0.14)';
        ctx.fillRect(x * 86 + off + 2, r * rh + rh - 9, Math.min(w, 86) - 4, 7);
        // speckle
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        for (let k = 0; k < 5; k++) ctx.fillRect(x * 86 + off + 4 + Math.random() * 70, r * rh + 4 + Math.random() * (rh - 10), 3, 2);
      }
    }
  });
}

function canvasWeaveTexture() {
  // Sail canvas: fine crosshatch weave, horizontal seams every
  // panel, and a few sun-bleached stains — cloth, not a flat card.
  return canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#f2e8c9';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(120,100,60,0.16)';
    ctx.lineWidth = 1;
    for (let i = 0; i < s; i += 4) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(s, i); ctx.stroke();
    }
    // seams
    ctx.strokeStyle = 'rgba(110,79,42,0.55)';
    ctx.lineWidth = 2;
    for (let y = 0; y <= s; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
    }
    // sun-bleach stains
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = 'rgba(180,150,90,0.10)';
      ctx.beginPath();
      ctx.ellipse(Math.random() * s, Math.random() * s, 20 + Math.random() * 30, 12 + Math.random() * 18, Math.random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function timberTexture() {
  // Timber grain: vertical streaks in three browns over the base,
  // for the cap, door, spars and fence.
  return canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#6e4f2a';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * s;
      const w = 1 + Math.random() * 4;
      const tones = ['rgba(74,52,25,0.35)', 'rgba(154,116,64,0.35)', 'rgba(42,33,24,0.25)'];
      ctx.fillStyle = tones[i % 3];
      ctx.fillRect(x, 0, w, s);
    }
    // knots
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = 'rgba(42,33,24,0.4)';
      ctx.beginPath();
      ctx.ellipse(Math.random() * s, Math.random() * s, 4 + Math.random() * 4, 6 + Math.random() * 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function cliffTexture() {
  // Cliff strata: horizontal rock bands with speckle and a darker
  // foot, so the mound reads as layered rock, not a grey cone.
  return canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#5f6367';
    ctx.fillRect(0, 0, s, s);
    const bands = ['#6b6f75', '#565b61', '#7a7466', '#4e5257', '#6e6252', '#5f6367'];
    let y = 0;
    for (let b = 0; b < bands.length; b++) {
      const h = 40 + Math.random() * 50;
      ctx.fillStyle = bands[b];
      ctx.fillRect(0, y, s, h);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(0, y + h - 4, s, 4);
      y += h;
    }
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(Math.random() * s, Math.random() * s, 2 + Math.random() * 4, 2);
    }
  });
}

function burlapTexture() {
  // Grain sacks: coarse burlap weave with a stitched band.
  return canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#d8c49a';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(120,90,40,0.28)';
    ctx.lineWidth = 1;
    for (let i = 0; i < s; i += 5) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(s, i); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(110,79,42,0.35)';
    ctx.fillRect(0, s * 0.42, s, 5);
    ctx.fillRect(0, s * 0.58, s, 5);
  });
}

function seaTexture() {
  // Dawn sea: horizontal streaks of light and dark over the blue,
  // so the water reads as moving water, not a flat band.
  return canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#4a7a96';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 60; i++) {
      const y = Math.random() * s;
      const light = Math.random() > 0.5;
      ctx.fillStyle = light ? 'rgba(255,240,200,0.07)' : 'rgba(20,50,70,0.10)';
      ctx.fillRect(0, y, s, 2 + Math.random() * 5);
    }
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      const y = Math.random() * s;
      const x = Math.random() * s;
      ctx.fillRect(x, y, 20 + Math.random() * 60, 1.5);
    }
  });
}

function glowTexture() {
  // Radial glow sprite for the dawn sun: warm core, soft falloff.
  return canvasTexture(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,223,158,0.95)');
    g.addColorStop(0.35, 'rgba(255,200,120,0.45)');
    g.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

function blobShadowTexture() {
  // Contact grounding: a soft dark disc under the tower, stones
  // and sacks, so the mill sits on the cliff instead of floating.
  return canvasTexture(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(20,16,10,0.5)');
    g.addColorStop(0.7, 'rgba(20,16,10,0.22)');
    g.addColorStop(1, 'rgba(20,16,10,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

// Shared M5 materials — one texture per role, reused everywhere.
// texRefs records which roles carry a map, for the render check.
const texRefs = {};
function sharedTextures() {
  if (texRefs.stone) return texRefs;
  const stone = stoneTexture();
  stone.wrapS = stone.wrapT = THREE.RepeatWrapping;
  stone.repeat.set(3, 2);
  const weave = canvasWeaveTexture();
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  const timber = timberTexture();
  timber.wrapS = timber.wrapT = THREE.RepeatWrapping;
  timber.repeat.set(2, 1);
  const cliff = cliffTexture();
  cliff.wrapS = cliff.wrapT = THREE.RepeatWrapping;
  cliff.repeat.set(4, 1);
  const burlap = burlapTexture();
  burlap.wrapS = burlap.wrapT = THREE.RepeatWrapping;
  const sea = seaTexture();
  sea.wrapS = sea.wrapT = THREE.RepeatWrapping;
  sea.repeat.set(5, 3);
  texRefs.stone = stone;
  texRefs.weave = weave;
  texRefs.timber = timber;
  texRefs.cliff = cliff;
  texRefs.burlap = burlap;
  texRefs.sea = sea;
  texRefs.glow = glowTexture();
  texRefs.blob = blobShadowTexture();
  return texRefs;
}

function initThree() {
  const wrap = $('canvas-wrap');
  if (!wrap) return false;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch {
    return false;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(wrap.clientWidth, wrap.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  wrap.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = skyTexture();
  scene.fog = new THREE.Fog(0xd8e2ea, 30, 90);

  camera = new THREE.PerspectiveCamera(46, wrap.clientWidth / wrap.clientHeight, 0.1, 200);
  camera.position.set(0, 8, 22);
  camera.lookAt(0, 5.5, 0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  // Dawn sun, low over the sea to the east.
  sunLight = new THREE.DirectionalLight(0xffd9a0, 2.6);
  sunLight.position.set(18, 9, -14);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -16;
  sunLight.shadow.camera.right = 16;
  sunLight.shadow.camera.top = 16;
  sunLight.shadow.camera.bottom = -16;
  sunLight.shadow.camera.far = 60;
  sunLight.shadow.bias = -0.0004;
  scene.add(sunLight);
  scene.add(new THREE.HemisphereLight(0xbfd9ee, 0x8a7a5a, 0.85));
  // Cool western fill: a rim from the opposite side, so the tower
  // separates from the dawn sky instead of washing into it (M5).
  const fillLight = new THREE.DirectionalLight(0x9db8d6, 0.55);
  fillLight.position.set(-14, 6, 10);
  scene.add(fillLight);

  // The sun disc itself, low on the horizon, with a soft glow
  // sprite so it reads as dawn light, not a flat pale circle (M5).
  sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.2, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xffdf9e, fog: false }),
  );
  sunMesh.position.set(26, 7.5, -34);
  scene.add(sunMesh);
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: sharedTextures().glow, color: 0xffdf9e, transparent: true,
    depthWrite: false, fog: false,
  }));
  sunGlow.scale.set(16, 16, 1);
  sunGlow.position.copy(sunMesh.position);
  scene.add(sunGlow);
  sunGlowRef = sunGlow;

  buildSeaAndCliff();
  buildClouds();
  buildGustStreak();

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(wrap.clientWidth, wrap.clientHeight), 0.32, 0.5, 0.85);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  window.addEventListener('resize', onResize);
  onResize();
  return true;
}

function onResize() {
  const wrap = $('canvas-wrap');
  if (!renderer || !wrap) return;
  const w = wrap.clientWidth;
  const h = wrap.clientHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  frameCamera();
}

function frameCamera() {
  const wrap = $('canvas-wrap');
  if (!wrap) return;
  const aspect = wrap.clientWidth / wrap.clientHeight;
  if (aspect < 1) {
    // Portrait: pull back and raise the look-at so the rotor clears the HUD.
    camera.position.set(0, 11.5, 29);
    camera.lookAt(0, 6.8, 0);
    camBaseY = 11.5; camBaseLookY = 6.8;
  } else {
    // Landscape: a touch higher and further back than M4, so the
    // rotor's top clears the wind-rose chips (M5) without pushing
    // the stones off the bottom of the frame.
    camera.position.set(0, 8.6, 23);
    camera.lookAt(0, 6.0, 0);
    camBaseY = 8.6; camBaseLookY = 6.0;
  }
}

// The sea to the east, the cliff under the mill, the mill yard.
function buildSeaAndCliff() {
  const T = sharedTextures();
  // Sea: a wide plane stretching to the horizon behind the mill,
  // now with a streaked dawn-water texture (M5 — no flat band).
  seaMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 70),
    new THREE.MeshStandardMaterial({ map: T.sea, color: 0xffffff, metalness: 0.1, roughness: 0.35 }),
  );
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.set(0, -0.6, -38);
  seaMesh.receiveShadow = true;
  scene.add(seaMesh);
  // A pale glitter line where the sun hits the water.
  const glitter = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 1.2),
    new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0.5 }),
  );
  glitter.rotation.x = -Math.PI / 2;
  glitter.position.set(14, -0.55, -26);
  scene.add(glitter);
  // Wave ridges: thin white-capped crests drifting slowly toward
  // the cliff, so the sea moves even in a still frame (M5).
  waveRidges = [];
  for (let i = 0; i < 4; i++) {
    const ridge = new THREE.Mesh(
      new THREE.BoxGeometry(7 + i * 3, 0.07, 0.32),
      new THREE.MeshBasicMaterial({ color: 0xeaf2f6, transparent: true, opacity: 0.4 - i * 0.06 }),
    );
    ridge.position.set(-14 + i * 9, -0.5, -13 - i * 6);
    ridge.rotation.y = (Math.random() - 0.5) * 0.2;
    ridge.userData.speed = 0.25 + i * 0.08;
    scene.add(ridge);
    waveRidges.push(ridge);
  }

  // Cliff: a broad slate platform the mill stands on, now with
  // strata bands (M5 — no smooth grey mound).
  const cliff = new THREE.Mesh(
    new THREE.CylinderGeometry(9.5, 11.5, 2.4, 10),
    new THREE.MeshStandardMaterial({ map: T.cliff, color: 0xffffff, metalness: 0.05, roughness: 0.95 }),
  );
  cliff.position.set(0, -1.2, 0);
  cliff.receiveShadow = true;
  cliff.castShadow = true;
  scene.add(cliff);
  // Boulders at the cliff foot, so the platform meets the sea
  // with weight instead of a clean cone edge.
  for (let i = 0; i < 7; i++) {
    const boulder = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.7 + Math.random() * 0.9, 0),
      new THREE.MeshStandardMaterial({ color: 0x565b61, roughness: 0.95 }),
    );
    const a = -0.6 + (i / 6) * 1.9 + Math.random() * 0.2;
    const r = 10.2 + Math.random() * 1.2;
    boulder.position.set(Math.sin(a) * r, -0.9, -Math.cos(a) * r * 0.7 - 2);
    boulder.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    boulder.castShadow = true;
    scene.add(boulder);
  }
  // A stone path from the mill door to the fence — the miller's
  // walk, worn into the yard.
  for (let i = 0; i < 5; i++) {
    const slab = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.6, 0.1, 8),
      new THREE.MeshStandardMaterial({ color: 0x8a8578, roughness: 0.95 }),
    );
    slab.position.set((Math.random() - 0.5) * 0.4, 0.05, 3.6 + i * 0.95);
    slab.receiveShadow = true;
    scene.add(slab);
  }
  // Grass and wheat tufts on the cliff top.
  for (let i = 0; i < 40; i++) {
    const tuft = new THREE.Mesh(
      new THREE.ConeGeometry(0.09, 0.5 + Math.random() * 0.35, 5),
      new THREE.MeshStandardMaterial({ color: i % 3 ? 0x9aa864 : 0xc9a44a, roughness: 0.9 }),
    );
    const a = Math.random() * Math.PI * 2;
    const r = 4.5 + Math.random() * 4.2;
    tuft.position.set(Math.sin(a) * r, 0.2, Math.cos(a) * r);
    tuft.castShadow = true;
    scene.add(tuft);
  }
  // A timber fence along the cliff edge.
  for (let i = -3; i <= 3; i++) {
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.9, 0.14),
      new THREE.MeshStandardMaterial({ map: T.timber, color: 0xffffff, roughness: 0.9 }),
    );
    post.position.set(i * 1.5, 0.45, 8.2);
    post.castShadow = true;
    scene.add(post);
  }
  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(10.5, 0.1, 0.1),
    new THREE.MeshStandardMaterial({ map: T.timber, color: 0xffffff, roughness: 0.9 }),
  );
  rail.position.set(0, 0.8, 8.2);
  scene.add(rail);
}

function buildClouds() {
  cloudGroup = new THREE.Group();
  // Unlit cream: a lit Standard material shades the far side
  // dark, and dawn clouds read as grey smudges (M5 menu shot).
  const mat = new THREE.MeshBasicMaterial({ color: 0xfff6e0, transparent: true, opacity: 0.85 });
  for (let i = 0; i < 7; i++) {
    const cloud = new THREE.Group();
    const puffs = 3 + Math.floor(Math.random() * 3);
    for (let j = 0; j < puffs; j++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1.2 + Math.random() * 1.4, 10, 8), mat);
      puff.position.set(j * 1.8 - puffs, Math.random() * 0.5, Math.random() * 0.8);
      puff.scale.y = 0.45;
      cloud.add(puff);
    }
    cloud.position.set(-24 + Math.random() * 48, 13 + Math.random() * 7, -18 - Math.random() * 14);
    cloud.userData.speed = 0.15 + Math.random() * 0.2;
    cloudGroup.add(cloud);
  }
  scene.add(cloudGroup);
}

// A gust streak: a pale ribbon that sweeps across the sky on a
// gust turn, so the doubling wind is visible, not just a number.
function buildGustStreak() {
  const geo = new THREE.BufferGeometry();
  const pts = [];
  for (let i = 0; i <= 20; i++) pts.push(new THREE.Vector3(-14 + i * 1.4, 11 + Math.sin(i * 0.5) * 0.8, -12));
  geo.setFromPoints(pts);
  gustStreak = new THREE.Line(geo, new THREE.LineBasicMaterial({
    color: 0xfff2c0, transparent: true, opacity: 0,
  }));
  scene.add(gustStreak);
}
function fireGustStreak() {
  state.gustAnim = { t: 0, dur: 1.1 };
}
function updateGustStreak(dt) {
  if (!state.gustAnim || !gustStreak) return;
  state.gustAnim.t += dt;
  const k = state.gustAnim.t / state.gustAnim.dur;
  if (k >= 1) {
    gustStreak.material.opacity = 0;
    state.gustAnim = null;
    return;
  }
  gustStreak.material.opacity = 0.9 * (k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8);
  gustStreak.position.x = -8 + k * 16;
}

function clearBoardGroup() {
  if (boardGroup) {
    scene.remove(boardGroup);
    boardGroup.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) { if (m.map) m.map.dispose(); m.dispose(); }
      }
    });
  }
  boardGroup = new THREE.Group();
  scene.add(boardGroup);
  sailViews = [];
  stoneViews = [];
  sackViews = [];
  rotorGroup = null;
}

const stoneMat = () => new THREE.MeshStandardMaterial({ map: sharedTextures().stone, color: 0xffffff, metalness: 0.05, roughness: 0.95 });
const timberMat = () => new THREE.MeshStandardMaterial({ map: sharedTextures().timber, color: 0xffffff, metalness: 0.05, roughness: 0.85 });
const timberLightMat = () => new THREE.MeshStandardMaterial({ color: 0x9a7440, metalness: 0.05, roughness: 0.85 });
const canvasMat = () => new THREE.MeshStandardMaterial({
  map: sharedTextures().weave, color: 0xffffff, metalness: 0, roughness: 0.9, side: THREE.DoubleSide,
  emissive: 0x8a7a4a, emissiveIntensity: 0.12,
});
const goldMat = () => new THREE.MeshStandardMaterial({ color: 0xc9a44a, metalness: 0.6, roughness: 0.4 });

// A soft contact shadow: a dark radial disc laid flat on the
// cliff top, so a form sits on the ground instead of floating.
function blobShadow(x, z, radius, opacity = 1) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({ map: sharedTextures().blob, transparent: true, opacity: 0.85 * opacity, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.03, z);
  return m;
}

// The windmill for one day: stone tower, timber cap, the rotor
// with the day's sails, the millstones at the base, and the grain
// sacks by the door. Sails the day does not rig are left furled
// (a folded panel at the hub), so the rotor always reads as four.
function buildLevelView(level) {
  clearBoardGroup();
  // Tower: coursed stone, with a stone trim ring at the foot and
  // a timber gallery ring under the cap — the silhouette break
  // that makes the mill read as a mill, not a tapered tube (M5).
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 3.0, 7.5, 12), stoneMat());
  tower.position.set(0, 3.75, 0);
  tower.castShadow = true;
  tower.receiveShadow = true;
  boardGroup.add(tower);
  const trim = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.3, 0.5, 12), stoneMat());
  trim.position.set(0, 0.25, 0);
  trim.castShadow = true;
  trim.receiveShadow = true;
  boardGroup.add(trim);
  // The gallery: a timber ring platform under the cap with a low
  // railing — the classic windmill walkway.
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.5, 0.28, 12), timberMat());
  gallery.position.set(0, 7.35, 0);
  gallery.castShadow = true;
  boardGroup.add(gallery);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.7, 0.09), timberLightMat());
    post.position.set(Math.sin(a) * 2.6, 7.85, Math.cos(a) * 2.6);
    boardGroup.add(post);
  }
  const galleryRail = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.05, 6, 24), timberLightMat());
  galleryRail.rotation.x = Math.PI / 2;
  galleryRail.position.set(0, 8.2, 0);
  boardGroup.add(galleryRail);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2.5, 2.2, 12), timberMat());
  cap.position.set(0, 8.6, 0);
  cap.castShadow = true;
  boardGroup.add(cap);
  // Finial: a small brass ball and rod on the cap's peak.
  const finialRod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.8, 8), goldMat());
  finialRod.position.set(0, 10.9, 0);
  boardGroup.add(finialRod);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), goldMat());
  finial.position.set(0, 11.3, 0);
  boardGroup.add(finial);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.9, 0.18), timberMat());
  door.position.set(0, 0.95, 2.85);
  boardGroup.add(door);
  // A lintel over the door, and a small round window above it.
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 0.24), timberLightMat());
  lintel.position.set(0, 2.0, 2.85);
  boardGroup.add(lintel);
  for (const wy of [4.4, 6.2]) {
    const win = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.9, 0.1),
      new THREE.MeshStandardMaterial({ color: 0xffe9b0, emissive: 0xffc86e, emissiveIntensity: 0.7 }),
    );
    win.position.set(0, wy, 2.62);
    boardGroup.add(win);
  }
  // Contact shadow under the tower (M5).
  boardGroup.add(blobShadow(0, 0, 3.6));
  // The rotor hub on the front of the cap, facing the camera.
  rotorGroup = new THREE.Group();
  rotorGroup.position.set(0, 7.6, 2.6);
  boardGroup.add(rotorGroup);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.7, 12), timberLightMat());
  hub.rotation.x = Math.PI / 2;
  hub.castShadow = true;
  rotorGroup.add(hub);
  const hubCap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), goldMat());
  hubCap.position.z = 0.45;
  rotorGroup.add(hubCap);

  // Four sail slots around the hub. The day's sails are rigged
  // (cream canvas); the rest are furled (a folded timber spar).
  const rigged = new Set(level.sails.map((s) => s.id));
  const allIds = ['s0', 's1', 's2', 's3'];
  allIds.forEach((id, i) => {
    const sail = level.sails.find((s) => s.id === id);
    const arm = new THREE.Group();
    arm.rotation.z = i * (Math.PI / 2);
    rotorGroup.add(arm);
    // The spar runs outward from the hub.
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.4, 0.16), timberMat());
    spar.position.y = 2.5;
    spar.castShadow = true;
    arm.add(spar);
    if (sail) {
      // The canvas panel hangs off the spar; its pitch around the
      // spar shows the sail's notch (0 = flat to the wind).
      const panelGroup = new THREE.Group();
      panelGroup.position.y = 2.5;
      arm.add(panelGroup);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3.9), canvasMat());
      panel.position.x = 0.95;
      panel.castShadow = true;
      panelGroup.add(panel);
      // The lattice frame: side rails and five battens across the
      // canvas, so the sail reads as framed cloth on a timber
      // lattice, not a flat card (M5).
      for (const rx of [0.12, 1.78]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 3.9, 0.06), timberMat());
        rail.position.set(rx, 0, 0.02);
        panelGroup.add(rail);
      }
      for (let b = -2; b <= 2; b++) {
        const batten = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.09, 0.05), timberLightMat());
        batten.position.set(0.95, b * 0.78, 0.02);
        panelGroup.add(batten);
      }
      // A brass tip cap where the spar meets the canvas.
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), goldMat());
      tip.position.set(0.95, 1.95, 0.05);
      panelGroup.add(tip);
      sailViews.push({ sail, group: arm, panel: panelGroup, spar, turnFlash: 0 });
    } else {
      // Furled: a folded spar with no canvas — the mill is not
      // rigged for this sail today.
      const fold = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.6, 0.3), timberLightMat());
      fold.position.y = 2.5;
      arm.add(fold);
    }
  });

  // Millstones at the base, one per stone, with a grain sack
  // beside each that fills as its order is ground.
  level.stones.forEach((stone, i) => {
    const group = new THREE.Group();
    const x = -4.6 + i * 2.6;
    group.position.set(x, 0, 4.6);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.1, 0.35, 14), stoneMat());
    base.position.y = 0.18;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.85, 0.28, 14),
      new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.8, emissive: 0xc9a44a, emissiveIntensity: 0 }),
    );
    disc.position.y = 0.5;
    disc.castShadow = true;
    group.add(disc);
    // The hopper: a timber funnel above the stone that feeds it
    // grain — the stone reads as a millstone, not a grey disc (M5).
    const hopper = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.7, 10), timberMat());
    hopper.rotation.x = Math.PI;
    hopper.position.set(0, 1.25, -0.35);
    hopper.castShadow = true;
    group.add(hopper);
    const chute = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.5, 0.22), timberLightMat());
    chute.position.set(0, 0.85, -0.35);
    chute.rotation.x = 0.3;
    group.add(chute);
    // The grain sack: burlap now (M5 — no more white snowballs),
    // a small sack that grows golden as the order is ground.
    const sack = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 10, 8),
      new THREE.MeshStandardMaterial({ map: sharedTextures().burlap, color: 0xffffff, roughness: 0.95 }),
    );
    sack.scale.set(1, 0.75, 1);
    sack.position.set(0.95, 0.42, 0.4);
    sack.castShadow = true;
    group.add(sack);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 6, 10), timberMat());
    tie.position.set(0.95, 0.85, 0.4);
    tie.rotation.x = Math.PI / 2;
    group.add(tie);
    // Contact shadow under the stone (M5).
    group.add(blobShadow(0, 0, 1.7, 0.8));
    boardGroup.add(group);
    stoneViews.push({ stone, group, disc, sack, glow: 0 });
    sackViews.push({ stone, sack });
  });

  // Grain sacks stacked by the mill door — the day's tally.
  sackGroup = new THREE.Group();
  sackGroup.position.set(3.4, 0, 3.4);
  for (let i = 0; i < 3; i++) {
    const sack = new THREE.Mesh(
      new THREE.SphereGeometry(0.6, 10, 8),
      new THREE.MeshStandardMaterial({ map: sharedTextures().burlap, color: 0xffffff, roughness: 0.95 }),
    );
    sack.scale.set(1, 0.8, 1);
    sack.position.set((i % 2) * 0.9, 0.48 + Math.floor(i / 2) * 0.85, (i % 2) * 0.3);
    sack.castShadow = true;
    sackGroup.add(sack);
  }
  sackGroup.add(blobShadow(0.45, 0.15, 1.3, 0.8));
  boardGroup.add(sackGroup);
  syncLevelView(true);
}

// ------------------------------------------------------------------ particles
const particlePool = [];
function spawnBurst(x, y, z, count, color, speed = 1.6, size = 0.09) {
  for (let i = 0; i < count; i++) {
    const p = particlePool.find((q) => !q.visible);
    let mesh;
    if (p) { mesh = p; }
    else {
      mesh = new THREE.Mesh(
        new THREE.SphereGeometry(size, 6, 5),
        new THREE.MeshBasicMaterial({ color, transparent: true }),
      );
      mesh.userData = { vx: 0, vy: 0, vz: 0, life: 0 };
      scene.add(mesh);
      particlePool.push(mesh);
    }
    mesh.visible = true;
    mesh.material.color.setHex(color);
    mesh.material.opacity = 1;
    mesh.position.set(x, y, z);
    const a = Math.random() * Math.PI * 2;
    const up = Math.random() * 1.2 + 0.4;
    mesh.userData.vx = Math.cos(a) * speed * (0.4 + Math.random() * 0.6);
    mesh.userData.vz = Math.sin(a) * speed * (0.4 + Math.random() * 0.6);
    mesh.userData.vy = up * speed;
    mesh.userData.life = 0.7 + Math.random() * 0.5;
  }
}
function updateParticles(dt) {
  for (const mesh of particlePool) {
    if (!mesh.visible) continue;
    mesh.userData.life -= dt;
    if (mesh.userData.life <= 0) { mesh.visible = false; continue; }
    mesh.position.x += mesh.userData.vx * dt;
    mesh.position.y += mesh.userData.vy * dt;
    mesh.position.z += mesh.userData.vz * dt;
    mesh.userData.vy -= 3.5 * dt;
    mesh.material.opacity = Math.min(1, mesh.userData.life * 2);
  }
}
function clearParticles() {
  for (const mesh of particlePool) mesh.visible = false;
}

// ------------------------------------------------------------------ juice
function addTrauma(amount) {
  state.trauma = Math.min(1, state.trauma + amount * (settings.shake / 100));
}
function hitStop(seconds) {
  state.hitStopUntil = performance.now() + seconds * 1000;
}
// The grind pulse: the HUD score pops the instant sacks are
// ground, then eases back in the animate loop. The score is the
// one number that must move when the mill grinds.
function setGrindPulse(v) {
  state.grindPulse = v;
  const hs = $('hud-score');
  if (hs) hs.style.transform = v > 0 ? `scale(${(1 + v * 0.12).toFixed(3)})` : '';
}
function flash() {
  if (settings.reduceFlashing) return;
  const el = $('flash');
  if (!el) return;
  el.classList.remove('on');
  void el.offsetWidth;
  el.classList.add('on');
}
function toast(text, ms = 4000) {
  const el = $('toast');
  const txt = $('toast-text');
  if (!el || !txt) return;
  txt.textContent = text;
  el.classList.add('show');
  const sr = $('sr-status');
  if (sr) sr.textContent = text;
  clearTimeout(toast._t);
  toast._t = setTimeout(hideToast, ms);
}
function hideToast() {
  const el = $('toast');
  if (el) el.classList.remove('show');
  const txt = $('toast-text');
  if (txt) txt.textContent = '';
  const sr = $('sr-status');
  if (sr) sr.textContent = '';
}
function popAt(screenX, screenY, text, kind = '', ms = 2400) {
  const layer = $('pops');
  if (!layer) return;
  const el = document.createElement('div');
  el.className = `pop ${kind}`;
  el.textContent = text;
  el.style.left = `${screenX}px`;
  el.style.top = `${screenY}px`;
  // The rise animation is percentage-based, so its duration must
  // match the pop's lifetime — otherwise a long-lived pop (the
  // 3.6s gust call) fades out after 2s and a slow observer never
  // sees it (M3 live playtest: the gust pop fired in-view but
  // expired before the screenshot). Full opacity now lasts to 75%
  // of the stated lifetime.
  el.style.animationDuration = `${ms}ms`;
  layer.appendChild(el);
  setTimeout(() => el.remove(), ms);
}
function screenOf(world) {
  if (!camera) return null;
  const v = world.clone().project(camera);
  const wrap = $('canvas-wrap');
  if (!wrap) return null;
  return {
    x: (v.x * 0.5 + 0.5) * wrap.clientWidth,
    y: (-v.y * 0.5 + 0.5) * wrap.clientHeight,
  };
}
function feelInfo() {
  return {
    trauma: state.trauma,
    feedback: { ...state.feedback },
    shake: settings.shake,
    reduceFlashing: settings.reduceFlashing,
    hover: state.hoverSailId,
    particles: particlePool.filter((p) => p.visible).length,
    sun: state.sunLevel,
    grindPulse: state.grindPulse,
  };
}

// ------------------------------------------------------------------ screens
function showScreen(name) {
  const screens = ['menu', 'levels', 'howto', 'settings', 'complete', 'gameover', 'pause'];
  for (const s of screens) {
    const el = $(`screen-${s}`);
    if (el) el.classList.toggle('open', s === name);
  }
  if (name) {
    state.screenStack = state.screenStack.filter((s) => s !== name);
    state.screenStack.push(name);
  } else {
    state.screenStack = state.screenStack.filter((s) => s === 'menu' || s === 'pause');
  }
  const hud = $('hud');
  const hudBottom = $('hud-bottom');
  const hudShown = state.phase === 'playing' || state.phase === 'pause';
  if (hud) hud.classList.toggle('hidden', !hudShown);
  if (hudBottom) hudBottom.classList.toggle('hidden', !hudShown);
}
function closeTopScreen() {
  if (state.screenStack.length <= 1) return;
  state.screenStack.pop();
  const top = state.screenStack[state.screenStack.length - 1];
  if (state.phase === 'playing' && top === 'menu') { showScreen('pause'); return; }
  showScreen(top);
}

function startDemoLevel(id) {
  const level = levelById(id);
  if (!level) return;
  state.demo = true;
  state.demoLevel = id;
  state.levelId = id;
  const sol = solve(level);
  state.demoPath = sol ? sol.path : [];
  state.demoIndex = 0;
  state.demoNextAt = performance.now() + 600;
  const run = startRun(id);
  state.run = run;
  buildLevelView(level);
  syncLevelView(true);
  updateHud();
}

function startLevelById(id, opts = {}) {
  const level = levelById(id);
  if (!level) return false;
  ensureAudio();
  state.demo = false;
  state.autopilot = false;
  state.levelId = id;
  state.run = startRun(id);
  state.runTime = 0;
  state.phase = 'playing';
  state.paused = false;
  state.trauma = 0;
  state.warnedDeadlines = new Set();
  state.warnedLastTurn = false;
  state.warningStone = null;
  state.sunLevel = 1;
  state.sunTarget = 1;
  state.rotorTarget = 0.12;
  state.feedback = { angle: 0, ground: 0, denied: 0, miss: 0, gust: 0, wait: 0, restart: 0, win: 0, lose: 0 };
  state.pulsingPips = new Set();
  clearParticles();
  buildLevelView(level);
  buildSailDials(level);
  showScreen(null);
  startMusic();
  syncLevelView(true);
  updateHud();
  if (!opts.silent) showIntro(`Day ${id} — ${level.name}. ${level.hint}`);
  return true;
}

// The day-intro hint lives in its own banner above the sail
// dials — the old toast sat at top:190px and covered the lower
// wind-rose forecast rows until the first move (M1 playtest
// note, fixed at M2). It hides on the first action or after 6s.
function showIntro(text) {
  const el = $('intro');
  const txt = $('intro-text');
  if (!el || !txt) return;
  txt.textContent = text;
  el.classList.add('show');
  const sr = $('sr-status');
  if (sr) sr.textContent = text;
  clearTimeout(showIntro._t);
  showIntro._t = setTimeout(hideIntro, 6000);
}
function hideIntro() {
  const el = $('intro');
  if (el) el.classList.remove('show');
  const txt = $('intro-text');
  if (txt) txt.textContent = '';
  const sr = $('sr-status');
  if (sr) sr.textContent = '';
}

// ------------------------------------------------------------------ play
function doAngle(sailId, dir, via) {
  if (!state.run || state.phase !== 'playing' || state.demo) return false;
  ensureAudio();
  hideIntro(); // the day hint steps aside once the player acts
  const level = state.run.level;
  const sail = level.sails.find((s) => s.id === sailId);
  // Let act() name the denial (unknown sail, bad direction, or a
  // linked follower) — doAngle only adds the juice around it.
  const ok = act(state.run, { type: 'angle', sail: sailId, dir });
  if (!ok) {
    const reason = state.run.deniedReason || 'none';
    SFX.denied();
    addTrauma(0.08);
    state.feedback.denied += 1;
    state.lastDenialAt = performance.now();
    // A linked sail's denial names its driver and ratio (M4) —
    // "South Sail rides the North Sail 1:1 — angle the North
    // Sail and it follows." Never a bare id, never silence.
    let deniedText = DENIED_TEXT[reason] || DENIED_TEXT.none;
    if (reason === 'locked' && sail && sail.link) {
      const driver = level.sails.find((s) => s.id === sail.link.driver);
      deniedText = `${linkPhrase(level, sail)} — angle the ${driver ? driver.name : sail.link.driver} and it follows.`;
    }
    toast(`${DENIED_TITLE[reason] || 'Cannot angle'} — ${deniedText}`);
    const view = sailViews.find((v) => v.sail.id === sailId);
    if (view) {
      const wp = new THREE.Vector3();
      view.panel.getWorldPosition(wp);
      const s = screenOf(wp);
      if (s) popAt(s.x - 40, s.y - 20, DENIED_TITLE[reason] || 'Cannot angle', 'bad');
    }
    for (const btn of document.querySelectorAll(`.sail-dial[data-sail="${sailId}"]`)) {
      btn.classList.remove('denied');
      void btn.offsetWidth;
      btn.classList.add('denied');
      setTimeout(() => btn.classList.remove('denied'), 350);
    }
    syncLevelView();
    updateHud();
    return false;
  }
  const ev = state.run.lastEvent;
  const idx = level.sails.indexOf(sail);
  SFX.angle(idx);
  addTrauma(0.14);
  state.feedback.angle += 1;
  const view = sailViews[idx];
  if (view) view.turnFlash = 1;
  const followers = linkedFollowers(level, sailId);
  for (const f of followers) {
    const fv = sailViews.find((v) => v.sail.id === f.id);
    if (fv) fv.turnFlash = 1;
  }
  if (followers.length) {
    SFX.gear();
    addTrauma(0.06);
  }
  // The wind's answer: golden grain dust at every stone that
  // ground this turn, and a pop naming the sacks.
  const totalGround = ev && ev.catches ? ev.catches.reduce((s, c) => s + c.caught, 0) : 0;
  if (totalGround > 0) {
    grind(totalGround);
    setGrindPulse(1);
    for (const sv of stoneViews) {
      const wp = new THREE.Vector3(sv.group.position.x, 1.2, sv.group.position.z);
      spawnBurst(wp.x, 1.2, wp.z, 10, 0xe8c96a, 1.4, 0.08);
      sv.glow = 1;
    }
    const s = screenOf(new THREE.Vector3(0, 2.2, 4.6));
    if (s) popAt(s.x - 30, s.y - 10, `+${totalGround} sacks`, 'good');
  }
  if (ev && ev.newly && ev.newly.length) {
    for (const sid of ev.newly) {
      const sv = stoneViews.find((v) => v.stone.id === sid);
      if (sv) {
        const wp = new THREE.Vector3(sv.group.position.x, 1.0, sv.group.position.z);
        spawnBurst(wp.x, 1.0, wp.z, 16, 0xf2d488, 1.8, 0.1);
        const s = screenOf(wp);
        if (state.warningStone === sid) popAt(s.x - 34, s.y - 40, `✦ ${sv.stone.name} ground in time!`, 'gold', 4200);
        else popAt(s.x - 34, s.y - 40, `✦ ${sv.stone.name} done!`, 'good');
      }
    }
    SFX.ground();
    setGrindPulse(1);
    state.feedback.ground += 1;
    state.pulsingPips = new Set(ev.newly);
    // The pip pop is a one-beat celebration: it clears after two
    // seconds so a later repaint never replays it (only the ids
    // from this event are dropped, never a newer set).
    { const pips = state.pulsingPips; setTimeout(() => { for (const id of pips) state.pulsingPips.delete(id); }, 2000); }
    addTrauma(0.22);
    hitStop(0.04);
    flash();
  } else if (totalGround === 0) {
    // The sails caught nothing: a soft falling tone, a word, and
    // a small silver puff on the sail — angling is exploration,
    // and exploration must not sting.
    SFX.miss();
    state.feedback.miss += 1;
    addTrauma(0.05);
    if (view) {
      const wp = new THREE.Vector3();
      view.panel.getWorldPosition(wp);
      spawnBurst(wp.x, wp.y, wp.z, 6, 0x9aa8b8, 0.8, 0.07);
    }
    toast('The sails caught no wind — the mill turns, the grain waits.');
  }
  // A gust did the work: the streak sweeps the sky and the pop
  // names the doubling — the free power never looks like a bug.
  if (ev && ev.gust) {
    SFX.gust();
    state.feedback.gust += 1;
    fireGustStreak();
    const s = screenOf(new THREE.Vector3(0, 10, -8));
    if (s) popAt(s.x - 40, s.y, '☁ Gust! Square sails catch double', 'gold', 3600);
  }
  syncLevelView();
  updateHud();
  checkRunEnd();
  return true;
}

function doWait() {
  if (!state.run || state.phase !== 'playing' || state.demo) return false;
  ensureAudio();
  hideIntro(); // the day hint steps aside once the player acts
  const ok = act(state.run, { type: 'wait' });
  if (!ok) return false;
  const ev = state.run.lastEvent;
  state.feedback.wait += 1;
  addTrauma(0.06);
  const totalGround = ev && ev.catches ? ev.catches.reduce((s, c) => s + c.caught, 0) : 0;
  if (totalGround > 0) {
    grind(totalGround);
    setGrindPulse(1);
    for (const sv of stoneViews) {
      const wp = new THREE.Vector3(sv.group.position.x, 1.2, sv.group.position.z);
      spawnBurst(wp.x, 1.2, wp.z, 8, 0xe8c96a, 1.2, 0.08);
      sv.glow = 1;
    }
    const s = screenOf(new THREE.Vector3(0, 2.2, 4.6));
    if (s) popAt(s.x - 30, s.y - 10, `+${totalGround} sacks`, 'good');
  } else {
    SFX.miss();
    state.feedback.miss += 1;
    toast('The wind passed the mill by — the sails stand, the grain waits.');
  }
  if (ev && ev.newly && ev.newly.length) {
    for (const sid of ev.newly) {
      const sv = stoneViews.find((v) => v.stone.id === sid);
      if (sv) {
        const wp = new THREE.Vector3(sv.group.position.x, 1.0, sv.group.position.z);
        spawnBurst(wp.x, 1.0, wp.z, 16, 0xf2d488, 1.8, 0.1);
        const s = screenOf(wp);
        if (state.warningStone === sid) popAt(s.x - 34, s.y - 40, `✦ ${sv.stone.name} ground in time!`, 'gold', 4200);
        else popAt(s.x - 34, s.y - 40, `✦ ${sv.stone.name} done!`, 'good');
      }
    }
    SFX.ground();
    setGrindPulse(1);
    state.feedback.ground += 1;
    state.pulsingPips = new Set(ev.newly);
    { const pips = state.pulsingPips; setTimeout(() => { for (const id of pips) state.pulsingPips.delete(id); }, 2000); }
    addTrauma(0.22);
    hitStop(0.04);
    flash();
  }
  if (ev && ev.gust) {
    SFX.gust();
    state.feedback.gust += 1;
    fireGustStreak();
    const s = screenOf(new THREE.Vector3(0, 10, -8));
    if (s) popAt(s.x - 40, s.y, '☁ Gust! Square sails catch double', 'gold', 3600);
  }
  syncLevelView();
  updateHud();
  checkRunEnd();
  return true;
}

function checkRunEnd() {
  const run = state.run;
  if (!run || run.phase === 'playing') return;
  if (run.phase === 'won') {
    state.feedback.win += 1;
    state.phase = 'complete';
    state.sunTarget = 1;
    const rank = rankFor(run);
    const prevBest = save.best[run.level.id];
    const isBest = !prevBest || run.score > prevBest.score;
    if (isBest) {
      save.best[run.level.id] = { score: run.score, rank, turn: run.turn };
    }
    if (run.level.id < LEVELS.length) save.unlocked = Math.max(save.unlocked, run.level.id + 1);
    else save.unlocked = LEVELS.length;
    persistSave();
    SFX.win();
    addTrauma(0.3);
    hitStop(0.06);
    flash();
    for (const sv of stoneViews) {
      const wp = new THREE.Vector3(sv.group.position.x, 1.2, sv.group.position.z);
      spawnBurst(wp.x, 1.2, wp.z, 20, 0xf2d488, 2.2, 0.1);
    }
    $('complete-title').textContent = `Day ${run.level.id} ground!`;
    $('complete-score').textContent = `${run.score} sacks of flour`;
    $('complete-rank').textContent = `Rank ${rank}${isBest ? ' — new best!' : ''}`;
    $('complete-best').textContent = prevBest && !isBest
      ? `Best: ${prevBest.score} (Rank ${prevBest.rank})`
      : 'Best: this run';
    $('btn-next').style.display = run.level.id < LEVELS.length ? '' : 'none';
    showScreen('complete');
  } else {
    state.feedback.lose += 1;
    state.phase = 'gameover';
    state.sunTarget = 0.45;
    // A missed deadline gets its own sting; a day run out gets
    // the low fall. Either way the loss lands with a hit-stop,
    // like the win — the fail state must punch, not fizzle.
    if (run.failReason === 'late') SFX.stale(); else SFX.lose();
    addTrauma(0.3);
    hitStop(0.06);
    $('gameover-title').textContent = run.failReason === 'late' ? 'The order went stale' : 'The day ran out';
    // A late loss names the orders it missed, not just the count —
    // the player should know exactly which stone went stale.
    const shortNames = run.level.stones.filter((st, i) => run.ground[i] < st.quota).map((st) => st.name);
    $('gameover-reason').textContent = run.failReason === 'late'
      ? `An order missed its deadline on turn ${run.turn} — ${run.ground.filter((g, i) => g >= run.level.stones[i].quota).length} of ${run.level.stones.length} orders ground (${shortNames.join(', ')} still short).`
      : `The turn budget ran out on turn ${run.turn} — ${run.ground.filter((g, i) => g >= run.level.stones[i].quota).length} of ${run.level.stones.length} orders ground.`;
    showScreen('gameover');
  }
  updateHud();
}

function restartLevel() {
  if (!state.run) return;
  startLevelById(state.levelId, { silent: true });
  // Count after the restart: startLevelById resets the feedback
  // bundle, so counting before it would be wiped.
  state.feedback.restart += 1;
  // The fresh start gets its own bundle, not just a toast: a
  // rising chime and a small shake-settle, so restarting feels
  // like a new dawn rather than a silent reset.
  SFX.restart();
  addTrauma(0.05);
  toast(`Day ${state.levelId} — fresh start.`, 3000);
}

function syncLevelView(instant = false) {
  const run = state.run;
  if (!run) return;
  for (const sv of sailViews) {
    const idx = run.level.sails.indexOf(sv.sail);
    const angle = run.angles[idx];
    const target = notchToPitch(angle);
    if (instant) {
      sv.panel.rotation.y = target;
      sv.panel.userData.current = target;
    } else {
      sv.panel.userData.target = target;
      if (sv.panel.userData.current === undefined) sv.panel.userData.current = target;
    }
    // The turned sail's canvas flares for a beat.
    const mat = sv.panel.children[0] && sv.panel.children[0].material;
    if (mat) mat.emissiveIntensity = 0.12 + (sv.turnFlash || 0) * 0.5;
  }
  for (const sv of stoneViews) {
    const idx = run.level.stones.indexOf(sv.stone);
    const done = run.ground[idx] >= sv.stone.quota;
    const frac = Math.min(1, run.ground[idx] / sv.stone.quota);
    sv.disc.material.emissiveIntensity = (done ? 0.9 : 0.1) + (sv.glow || 0) * 0.8;
    // The sack grows golden as its order is ground.
    sv.sack.scale.set(1 + frac * 0.35, 0.75 + frac * 0.45, 1 + frac * 0.35);
    sv.sack.material.color.setHex(done ? 0xe8c96a : 0xd8c49a);
  }
  // The rotor spins faster while the sails catch wind.
  const totalCatch = run.lastEvent && run.lastEvent.catches
    ? run.lastEvent.catches.reduce((s, c) => s + c.caught, 0) : 0;
  state.rotorTarget = 0.12 + Math.min(0.5, totalCatch * 0.03);
}

// ------------------------------------------------------------------ HUD
function updateHud(suppressWarnings = false) {
  const run = state.run;
  if (!run) return;
  const level = run.level;
  $('hud-day').textContent = `Day ${level.id} — ${level.name}`;
  const turnsLeft = level.budget - run.turn;
  $('hud-turns-text').textContent = `Turn ${run.turn} / ${level.budget} — par ${level.par}`;
  const bar = $('hud-turns-bar');
  if (bar) bar.style.width = `${Math.min(100, (run.turn / level.budget) * 100)}%`;
  bar.classList.toggle('low', turnsLeft <= 2);
  $('hud-score').textContent = `${run.score} pts`;
  // Order cards: grain, quota, deadline, fill.
  const ordersEl = $('orders');
  if (ordersEl) {
    ordersEl.innerHTML = '';
    level.stones.forEach((stone, i) => {
      const done = run.ground[i] >= stone.quota;
      const dueIn = stone.deadline - run.turn;
      const card = document.createElement('div');
      card.className = `order-card${done ? ' done' : ''}${!done && dueIn <= 1 ? ' urgent' : ''}${state.pulsingPips.has(stone.id) ? ' just-ground' : ''}`;
      card.dataset.stone = stone.id;
      card.innerHTML = `
        <div class="order-head"><span class="order-grain">${stone.grain}</span><span class="order-name">${stone.name}</span></div>
        <div class="order-progress"><span class="order-count">${run.ground[i]} / ${stone.quota} sacks</span><span class="order-deadline">${done ? 'ground ✓' : `due in ${dueIn} turn${dueIn === 1 ? '' : 's'}`}</span></div>
        <div class="order-bar"><div class="order-fill" style="width:${Math.min(100, (run.ground[i] / stone.quota) * 100)}%"></div></div>`;
      ordersEl.appendChild(card);
    });
  }
  // Wind-rose board: the current wind (state, never an oracle)
  // and the next three winds as small chips.
  const wind = windAt(level, Math.max(1, run.turn + 1));
  const gust = gustAt(level, Math.max(1, run.turn + 1));
  const arrow = $('wind-arrow');
  if (arrow) arrow.style.transform = `rotate(${wind.dir * 45}deg)`;
  // The big wind read is the wind of the NEXT turn (the one the
  // next action will blow) — label it with its turn, so a gust
  // turn is never mistaken for the wind that just blew (M1
  // playtest note: the gust forecast looked offset by one).
  $('wind-turn').textContent = `T${Math.max(1, run.turn + 1)}`;
  $('wind-dir').textContent = DIRS[wind.dir];
  $('wind-strength').textContent = '●'.repeat(wind.str) + '○'.repeat(3 - wind.str);
  $('wind-gust').style.display = gust ? '' : 'none';
  const nextEl = $('wind-next');
  if (nextEl) {
    nextEl.innerHTML = '';
    for (let t = run.turn + 2; t <= Math.min(run.turn + 4, level.budget); t++) {
      const w = windAt(level, t);
      const chip = document.createElement('span');
      chip.className = 'wind-chip';
      chip.textContent = `T${t} ${DIRS[w.dir]} ${'●'.repeat(w.str)}${gustAt(level, t) ? ' ⚡' : ''}`;
      nextEl.appendChild(chip);
    }
  }
  // Gear readout: who drives whom, and at what ratio — the
  // depth systems unlocked at M4 (the link slot no longer reads
  // as a locked "?", and the driver is named, never an id).
  const gearLine = $('gear-line');
  if (gearLine) gearLine.textContent = gearLineFor(level);
  $('chip-gears').textContent = `Gears: ${countGears(level)} rigged`;
  $('chip-gusts').textContent = `Gusts: ${countGusts(level)} today`;
  $('chip-links').textContent = countLinks(level) > 0 ? `Links: ${countLinks(level)}` : 'Links: none today';
  // Sail dials: notch, compass arrow, angle buttons.
  for (const sv of sailViews) {
    const idx = level.sails.indexOf(sv.sail);
    const dial = document.querySelector(`.sail-dial[data-sail="${sv.sail.id}"]`);
    if (!dial) continue;
    dial.querySelector('.dial-notch').textContent = `${DIRS[run.angles[idx]]} (${run.angles[idx]})`;
    const arrowEl = dial.querySelector('.dial-arrow');
    if (arrowEl) arrowEl.style.transform = `rotate(${run.angles[idx] * 45}deg)`;
    dial.classList.toggle('locked', !!sv.sail.link);
    dial.classList.toggle('hover', state.hoverSailId === sv.sail.id);
  }
  // Deadline warnings: once per stone, and once for the last turn.
  if (!suppressWarnings && run.phase === 'playing') {
    level.stones.forEach((stone, i) => {
      const dueIn = stone.deadline - run.turn;
      if (run.ground[i] >= stone.quota) return;
      if (dueIn <= 1 && !state.warnedDeadlines.has(stone.id)) {
        state.warnedDeadlines.add(stone.id);
        state.warningStone = stone.id;
        toast(`⚠ ${stone.name} is due ${dueIn === 0 ? 'NOW' : 'next turn'} — ${stone.quota - run.ground[i]} sacks short.`, 5000);
      }
    });
    if (turnsLeft === 1 && !state.warnedLastTurn) {
      state.warnedLastTurn = true;
      toast('⚠ One turn left in the day.', 4000);
    }
  }
  const muteBtn = $('btn-mute-hud');
  if (muteBtn) muteBtn.textContent = musicOn ? '♪' : '♪̸';
}

function buildSailDials(level) {
  const wrap = $('sail-dials');
  if (!wrap) return;
  wrap.innerHTML = '';
  level.sails.forEach((sail, i) => {
    const dial = document.createElement('div');
    dial.className = 'sail-dial';
    dial.dataset.sail = sail.id;
    dial.innerHTML = `
      <div class="dial-top"><span class="dial-name">${sail.name}</span><span class="dial-key">${i + 1}</span></div>
      <div class="dial-compass"><span class="dial-arrow">➤</span><span class="dial-notch">N (0)</span></div>
      <div class="dial-btns">
        <button class="dial-btn dial-minus" aria-label="Angle ${sail.name} counter-clockwise">⟲</button>
        <button class="dial-btn dial-plus" aria-label="Angle ${sail.name} clockwise">⟳</button>
      </div>
      <div class="dial-drive">${sail.drive.map((d) => level.stones[d.stone].name).join(' + ')}${sail.link ? ` · ${linkShort(level, sail)}` : ''}</div>`;
    dial.querySelector('.dial-minus').addEventListener('click', () => doAngle(sail.id, -1, 'button'));
    dial.querySelector('.dial-plus').addEventListener('click', () => doAngle(sail.id, 1, 'button'));
    dial.addEventListener('mouseenter', () => setHoverSail(sail.id));
    dial.addEventListener('mouseleave', () => setHoverSail(null));
    wrap.appendChild(dial);
  });
}

function setHoverSail(sailId) {
  state.hoverSailId = sailId;
  updateHud(true);
}

function buildLevelGrid() {
  const grid = $('level-grid');
  if (grid) {
    grid.innerHTML = '';
    LEVELS.forEach((level) => {
      const unlocked = level.id <= save.unlocked;
      const best = save.best[level.id];
      const card = document.createElement('button');
      card.className = `level-card${unlocked ? '' : ' locked'}`;
      card.innerHTML = `
        <span class="level-num">Day ${level.id}</span>
        <span class="level-name">${level.name}</span>
        <span class="level-meta">par ${level.par} · ${level.stones.length} order${level.stones.length === 1 ? '' : 's'}</span>
        <span class="level-best">${best ? `Best ${best.score} · Rank ${best.rank}` : unlocked ? 'Not yet ground' : 'Locked'}</span>`;
      if (unlocked) card.addEventListener('click', () => { SFX.click(); startLevelById(level.id); });
      grid.appendChild(card);
    });
  }
  const bestEl = $('menu-best');
  if (bestEl) {
    const done = Object.keys(save.best).length;
    bestEl.textContent = done
      ? `${done} of ${LEVELS.length} days ground — best ${Math.max(...Object.values(save.best).map((b) => b.score))} pts`
      : 'Twelve days to grind. The dawn wind is waiting.';
  }
}

// ------------------------------------------------------------------ input
const raycaster = new THREE.Raycaster();
function pointerToSail(ev) {
  if (!renderer || !camera) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  const x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  const y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera({ x, y }, camera);
  const meshes = [];
  for (const sv of sailViews) meshes.push(...sv.panel.children);
  const hits = raycaster.intersectObjects(meshes, false);
  if (!hits.length) return null;
  const hit = hits[0].object;
  const view = sailViews.find((v) => v.panel.children.includes(hit));
  return view ? view.sail.id : null;
}

function onPointerDown(ev) {
  if (state.phase !== 'playing' || state.demo) return;
  const sailId = pointerToSail(ev);
  if (!sailId) return;
  doAngle(sailId, ev.shiftKey ? -1 : 1, 'canvas');
}

function onPointerMove(ev) {
  state.pointerX = ev.clientX;
  state.pointerY = ev.clientY;
  state.pointerDirty = true;
}

function updateHover() {
  if (!state.pointerDirty || !renderer || state.phase !== 'playing') return;
  state.pointerDirty = false;
  const sailId = pointerToSail({ clientX: state.pointerX, clientY: state.pointerY });
  if (sailId !== state.hoverSailId) setHoverSail(sailId);
}

function onKeyDown(ev) {
  if (ev.key === 'Escape') {
    if (state.phase === 'playing') pauseGame();
    else if (state.screenStack.length > 1) closeTopScreen();
    return;
  }
  if (ev.key === 'm' || ev.key === 'M') { toggleMute(); return; }
  // R restarts from playing, complete, game over and pause — it is
  // the cheap-failure key, so it must work on the end screens too,
  // not only while a turn is live.
  if (ev.key === 'r' || ev.key === 'R') {
    if (['playing', 'complete', 'gameover', 'pause'].includes(state.phase)) restartLevel();
    return;
  }
  if (state.phase !== 'playing' || state.demo) return;
  if (ev.key === ' ') {
    ev.preventDefault();
    doWait();
    return;
  }
  const n = Number(ev.key);
  if (n >= 1 && n <= 4) {
    const level = state.run.level;
    const sail = level.sails[n - 1];
    if (sail) doAngle(sail.id, ev.shiftKey ? -1 : 1, 'key');
  }
}

function pauseGame() {
  if (state.phase !== 'playing') return;
  state.phase = 'pause';
  state.paused = true;
  showScreen('pause');
}
function resumeGame() {
  if (state.phase !== 'pause') return;
  state.phase = 'playing';
  state.paused = false;
  showScreen(null);
}
function nextLevel() {
  const next = Math.min(LEVELS.length, state.levelId + 1);
  startLevelById(next);
}
function toMenu() {
  state.phase = 'menu';
  state.demo = false;
  state.autopilot = false;
  buildLevelGrid(); // the counter ("N of 12 days ground") must refresh
  // after a win — it was stale on return until the Days panel
  // rebuilt it (M1 playtest note, fixed at M2).
  showScreen('menu');
  startDemoLevel(1);
  updateHud();
}
function toggleMute() {
  musicOn = !musicOn;
  settings.music = musicOn;
  if (musicOn) startMusic(); else stopMusic();
  persistSave();
  syncMuteButtons();
}
function syncMuteButtons() {
  for (const id of ['btn-mute-menu', 'btn-mute-hud', 'btn-mute-pause']) {
    const el = $(id);
    if (el) el.textContent = musicOn ? '♪' : '♪̸';
  }
}

// ------------------------------------------------------------------ demo / autopilot
function updateDemo(now) {
  if (!state.demo || !state.run) return;
  if (now < state.demoNextAt) return;
  if (state.demoIndex >= state.demoPath.length) {
    // The demo day is done — restart it from the top.
    const run = startRun(state.demoLevel);
    state.run = run;
    state.demoIndex = 0;
    syncLevelView(true);
    updateHud();
    state.demoNextAt = now + 800;
    return;
  }
  const action = state.demoPath[state.demoIndex++];
  act(state.run, action);
  syncLevelView();
  updateHud(true);
  state.demoNextAt = now + 650;
}

function updateAutopilot(now) {
  if (!state.autopilot || !state.run) return;
  if (now < state.autoNextAt) return;
  if (state.autoIndex >= state.autoPath.length || state.run.phase !== 'playing') {
    state.autopilot = false;
    return;
  }
  const action = state.autoPath[state.autoIndex++];
  if (action.type === 'wait') doWait();
  else doAngle(action.sail, action.dir, 'autopilot');
  state.autoNextAt = now + 420;
}

// ------------------------------------------------------------------ animate
let lastNow = 0;
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastNow) / 1000 || 0);
  lastNow = now;
  if (performance.now() < state.hitStopUntil) return;
  // Sail panels ease toward their notch pitch.
  for (const sv of sailViews) {
    const target = sv.panel.userData.target !== undefined ? sv.panel.userData.target : sv.panel.rotation.y;
    const current = sv.panel.userData.current !== undefined ? sv.panel.userData.current : target;
    const next = current + (target - current) * Math.min(1, dt * 10);
    sv.panel.rotation.y = next;
    sv.panel.userData.current = next;
    sv.turnFlash = Math.max(0, (sv.turnFlash || 0) - dt * 3);
  }
  for (const sv of stoneViews) sv.glow = Math.max(0, (sv.glow || 0) - dt * 2);
  state.grindPulse = Math.max(0, state.grindPulse - dt * 2);
  // The HUD score eases back with the pulse it rode in on.
  { const hs = $('hud-score'); if (hs) hs.style.transform = state.grindPulse > 0 ? `scale(${(1 + state.grindPulse * 0.12).toFixed(3)})` : ''; }
  // The rotor idles; it spins faster while the sails catch wind.
  state.rotorSpeed += (state.rotorTarget - state.rotorSpeed) * Math.min(1, dt * 2);
  state.rotorSpin += state.rotorSpeed * dt;
  if (rotorGroup) rotorGroup.rotation.z = state.rotorSpin;
  // Clouds drift with the current wind.
  if (cloudGroup && state.run) {
    const wind = windAt(state.run.level, Math.max(1, state.run.turn + 1));
    const dirRad = wind.dir * STEP_ANGLE;
    for (const cloud of cloudGroup.children) {
      cloud.position.x += Math.sin(dirRad) * cloud.userData.speed * dt;
      cloud.position.z -= Math.cos(dirRad) * cloud.userData.speed * dt;
      if (cloud.position.x > 30) cloud.position.x = -30;
      if (cloud.position.x < -30) cloud.position.x = 30;
      if (cloud.position.z > 0) cloud.position.z = -32;
      if (cloud.position.z < -32) cloud.position.z = 0;
    }
  }
  // The dawn sun breathes with the day's fortune.
  state.sunLevel += (state.sunTarget - state.sunLevel) * Math.min(1, dt * 1.5);
  if (sunLight) sunLight.intensity = 2.6 * state.sunLevel;
  if (sunMesh) sunMesh.material.color.setHex(state.sunLevel > 0.8 ? 0xffdf9e : 0xd8a06a);
  if (sunGlowRef) sunGlowRef.material.opacity = 0.9 * state.sunLevel;
  // Wave ridges drift toward the cliff (M5 — the sea moves).
  for (const ridge of waveRidges) {
    ridge.position.x += ridge.userData.speed * dt;
    if (ridge.position.x > 32) ridge.position.x = -32;
  }
  updateGustStreak(dt);
  updateParticles(dt);
  updateHover();
  updateDemo(now);
  updateAutopilot(now);
  if (state.trauma > 0) {
    state.trauma = Math.max(0, state.trauma - dt * 1.6);
    const sh = state.trauma * state.trauma * 0.35;
    camera.position.x = (Math.random() - 0.5) * sh;
    camera.position.y = camBaseY + (Math.random() - 0.5) * sh;
    camera.lookAt(0, camBaseLookY, 0);
  }
  if (composer) composer.render();
  else if (renderer) renderer.render(scene, camera);
}

// ------------------------------------------------------------------ hook
window.__galehouse = {
  version: VERSION,
  levels() { return LEVELS.map((l) => ({ id: l.id, name: l.name, par: l.par, budget: l.budget })); },
  info() {
    const run = state.run;
    const wind = run ? windAt(run.level, Math.max(1, run.turn + 1)) : null;
    const base = {
      levelId: state.levelId,
      phase: state.phase,
      demo: state.demo,
      run: run ? {
        turn: run.turn, phase: run.phase, failReason: run.failReason,
        score: run.score, scoreParts: { ...run.scoreParts },
        sails: run.level.sails.map((s) => ({
          id: s.id, name: s.name, angle: run.angles[run.level.sails.indexOf(s)],
          angleable: !s.link, link: s.link ? { driver: s.link.driver, ratio: s.link.ratio } : null,
          drive: s.drive.map((d) => ({ stone: d.stone, ratio: d.ratio })),
        })),
        stones: run.level.stones.map((st, i) => ({
          id: st.id, name: st.name, grain: st.grain, quota: st.quota, deadline: st.deadline,
          ground: run.ground[i], done: run.ground[i] >= st.quota,
        })),
        wind: wind ? { dir: wind.dir, str: wind.str, gust: gustAt(run.level, Math.max(1, run.turn + 1)) } : null,
        deniedReason: run.deniedReason,
        lastEvent: run.lastEvent,
        gears: { total: countGears(run.level) },
        gusts: { total: countGusts(run.level) },
        links: { total: countLinks(run.level) },
      } : null,
    };
    if (run) {
      Object.assign(base, {
        turn: run.turn, turnsLeft: run.level.budget - run.turn,
        failReason: run.failReason, score: run.score,
        par: run.level.par, budget: run.level.budget,
        deniedReason: run.deniedReason,
        stones: base.run.stones,
        sails: base.run.sails,
      });
    }
    return base;
  },
  state: {
    get phase() { return state.phase; },
    get demo() { return state.demo; },
    get levelId() { return state.levelId; },
    get demoLevel() { return state.demoLevel; },
    get screenStack() { return [...state.screenStack]; },
  },
  angle(sailId, dir) { return doAngle(sailId, dir, 'hook'); },
  // 3D stone views — ground state + disc glow, for the render
  // check's world-visible-progression assertion.
  views() {
    return stoneViews.map((sv) => ({
      id: sv.stone.id, ground: state.run ? state.run.ground[state.run.level.stones.indexOf(sv.stone)] : 0,
      quota: sv.stone.quota, glow: sv.disc.material.emissiveIntensity,
    }));
  },
  // M5: which roles carry an authored texture (materials gate).
  materials() {
    const T = sharedTextures();
    return {
      stone: !!T.stone, weave: !!T.weave, timber: !!T.timber,
      cliff: !!T.cliff, burlap: !!T.burlap, sea: !!T.sea, glow: !!T.glow,
      towerTextured: !!boardGroup && boardGroup.children.some((o) =>
        o.material && o.material.map === T.stone),
      sailTextured: sailViews.length > 0 && sailViews.every((v) =>
        v.panel.children[0] && v.panel.children[0].material && v.panel.children[0].material.map === T.weave),
      seaTextured: !!seaMesh && !!seaMesh.material.map,
    };
  },
  // M5: the rotor's sweep vs the wind-rose forecast chips. The
  // rotor sweeps a disc of radius 4.4 around the hub (0, 7.6,
  // 2.6); the chips clear it when the closest point of their
  // rect sits outside that disc (the M4 bug was vertical
  // overlap — the chips sat under the arm — so the test is 2D,
  // not a Y comparison).
  layout() {
    if (!camera || !rotorGroup) return null;
    const hub = screenOf(new THREE.Vector3(0, 7.6, 2.6));
    const tip = screenOf(new THREE.Vector3(4.4, 7.6, 2.6));
    const next = document.getElementById('wind-next');
    const r = next ? next.getBoundingClientRect() : null;
    if (!hub || !tip || !r) return null;
    const radius = Math.hypot(tip.x - hub.x, tip.y - hub.y);
    const cx = Math.max(r.left, Math.min(hub.x, r.right));
    const cy = Math.max(r.top, Math.min(hub.y, r.bottom));
    const dist = Math.hypot(cx - hub.x, cy - hub.y);
    return {
      hubX: hub.x, hubY: hub.y, rotorRadius: radius,
      windNext: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
      clearancePx: dist - radius,
      clears: dist > radius + 8,
    };
  },
  wait() { return doWait(); },
  startLevel(id) { return startLevelById(id); },
  solution(id) {
    const level = levelById(id);
    if (!level) return null;
    const sol = solve(level);
    return sol ? { turns: sol.turns, path: sol.path } : null;
  },
  autopilot(id) {
    const level = levelById(id);
    if (!level) return false;
    startLevelById(id);
    const sol = solve(level);
    if (!sol) return false;
    state.autopilot = true;
    state.autoPath = sol.path;
    state.autoIndex = 0;
    state.autoNextAt = performance.now() + 350;
    return true;
  },
  save: {
    get data() { return JSON.parse(JSON.stringify(save)); },
    get settings() { return JSON.parse(JSON.stringify(save.settings)); },
    get unlocked() { return save.unlocked; },
    get best() { return JSON.parse(JSON.stringify(save.best)); },
  },
  feel() { return feelInfo(); },
  audio() { return audioInfo(); },
  // Screen position of a sail's canvas panel — the render check
  // clicks it to prove the canvas itself angles the sail. The
  // panel mesh sits 0.95 along the arm from the panel group
  // origin (the spar), so project the mesh itself, not the group.
  sailScreen(id) {
    const view = sailViews.find((v) => v.sail.id === id);
    if (!view || !camera) return null;
    const wp = new THREE.Vector3();
    view.panel.children[0].getWorldPosition(wp);
    return screenOf(wp);
  },
  stoneScreen(id) {
    const view = stoneViews.find((v) => v.stone.id === id);
    if (!view || !camera) return null;
    return screenOf(new THREE.Vector3(view.group.position.x, 1.0, view.group.position.z));
  },
  windScreen() {
    if (!camera) return null;
    return screenOf(new THREE.Vector3(0, 11, -10));
  },
  setShake(v) { settings.shake = Math.round(v * 100); persistSave(); },
  setFlash(v) { settings.reduceFlashing = v; persistSave(); document.body.classList.toggle('reduce-flashing', !!v); },
  setMusic(v) { settings.music = v; musicOn = v; if (v) startMusic(); else stopMusic(); persistSave(); syncMuteButtons(); },
  setTextSize(v) {
    settings.textSize = v; persistSave();
    document.body.classList.toggle('text-large', v === 'large');
    document.body.classList.toggle('text-xlarge', v === 'xlarge');
  },
  setContrast(v) { settings.contrast = v; persistSave(); document.body.classList.toggle('high-contrast', !!v); },
};

// ------------------------------------------------------------------ init
function applySettings() {
  document.body.classList.toggle('reduce-flashing', !!settings.reduceFlashing);
  document.body.classList.toggle('text-large', settings.textSize === 'large');
  document.body.classList.toggle('text-xlarge', settings.textSize === 'xlarge');
  document.body.classList.toggle('high-contrast', !!settings.contrast);
  $('volume-range').value = settings.volume;
  $('volume-value').textContent = `${settings.volume}%`;
  $('shake-range').value = settings.shake;
  $('shake-value').textContent = `${settings.shake}%`;
  $('music-toggle').checked = settings.music !== false;
  $('sfx-toggle').checked = settings.sfx !== false;
  $('reduce-flashing').checked = !!settings.reduceFlashing;
  $('text-size-select').value = settings.textSize;
  $('high-contrast-toggle').checked = !!settings.contrast;
  syncMuteButtons();
}

function bindUi() {
  $('btn-play').addEventListener('click', () => {
    ensureAudio();
    SFX.click();
    startLevelById(Math.min(save.unlocked, urlMill || 1) || 1);
  });
  $('btn-levels').addEventListener('click', () => { SFX.click(); buildLevelGrid(); showScreen('levels'); });
  $('btn-levels-back').addEventListener('click', () => { SFX.click(); showScreen('menu'); });
  $('btn-howto').addEventListener('click', () => { SFX.click(); showScreen('howto'); });
  $('btn-howto-close').addEventListener('click', () => { SFX.click(); showScreen('menu'); });
  $('btn-settings').addEventListener('click', () => { SFX.click(); showScreen('settings'); });
  $('btn-settings-close').addEventListener('click', () => { SFX.click(); showScreen(state.phase === 'playing' ? 'pause' : 'menu'); });
  $('btn-next').addEventListener('click', () => { SFX.click(); nextLevel(); });
  $('btn-replay').addEventListener('click', () => { SFX.click(); restartLevel(); });
  $('btn-menu-complete').addEventListener('click', () => { SFX.click(); toMenu(); });
  $('btn-retry').addEventListener('click', () => { SFX.click(); restartLevel(); });
  $('btn-menu-gameover').addEventListener('click', () => { SFX.click(); toMenu(); });
  $('btn-resume').addEventListener('click', () => { SFX.click(); resumeGame(); });
  $('btn-restart').addEventListener('click', () => { SFX.click(); restartLevel(); });
  $('btn-quit').addEventListener('click', () => { SFX.click(); toMenu(); });
  $('btn-mute-menu').addEventListener('click', toggleMute);
  $('btn-mute-hud').addEventListener('click', toggleMute);
  $('btn-mute-pause').addEventListener('click', toggleMute);
  $('btn-pause').addEventListener('click', pauseGame);
  $('btn-wait').addEventListener('click', () => { doWait(); });
  // The chips name THIS day's rigging (M4): the gears and gust
  // turns actually rigged, the links actually joined — not a
  // generic rule card. A day with none says so, and the links
  // chip names the first linked day (Day 7).
  $('chip-gears').addEventListener('click', () => {
    const level = state.run ? state.run.level : null;
    const geared = level ? level.sails.filter((s) => s.drive.length > 1) : [];
    if (geared.length) {
      const bits = geared.map((s) => `${s.name} shares its catch ${s.drive.map((d) => d.ratio).join(':')} between ${s.drive.map((d) => level.stones[d.stone].name).join(' and ')}`);
      toast(`Gears — ${bits.join('; ')}. A shared sail feeds the stone that is due first — read the gear line before you turn.`);
    } else {
      toast('Gears — no geared sail today: each sail drives one stone, so every catch goes where it is aimed.');
    }
  });
  $('chip-gusts').addEventListener('click', () => {
    const level = state.run ? state.run.level : null;
    const turns = level ? gustTurns(level) : [];
    if (turns.length) {
      toast(`Gusts — turn${turns.length > 1 ? 's' : ''} ${turns.join(', ')}: a sail square to the wind catches double then. The wind-rose marks gust turns with a ⚡.`);
    } else {
      toast('Gusts — no gust today: the wind blows steady, so the day is won on positioning alone.');
    }
  });
  $('chip-links').addEventListener('click', () => {
    const level = state.run ? state.run.level : null;
    const linked = level ? level.sails.filter((s) => s.link) : [];
    if (linked.length) {
      toast(`Links — ${linked.map((s) => linkPhrase(level, s)).join('; ')}. Angle the driver and the follower rides along.`);
    } else {
      toast('Links — no linked sails today. Links first appear on Day 7, when two sails are rigged together.');
    }
  });
  $('volume-range').addEventListener('input', (e) => {
    settings.volume = Number(e.target.value);
    $('volume-value').textContent = `${settings.volume}%`;
    if (masterGain) masterGain.gain.value = settings.volume / 100 * 0.9;
    persistSave();
  });
  $('shake-range').addEventListener('input', (e) => {
    settings.shake = Number(e.target.value);
    $('shake-value').textContent = `${settings.shake}%`;
    persistSave();
  });
  $('music-toggle').addEventListener('change', (e) => {
    settings.music = e.target.checked;
    musicOn = settings.music;
    if (musicOn) startMusic(); else stopMusic();
    persistSave();
    syncMuteButtons();
  });
  $('sfx-toggle').addEventListener('change', (e) => {
    settings.sfx = e.target.checked;
    sfxOn = settings.sfx;
    persistSave();
  });
  $('reduce-flashing').addEventListener('change', (e) => {
    settings.reduceFlashing = e.target.checked;
    document.body.classList.toggle('reduce-flashing', settings.reduceFlashing);
    persistSave();
  });
  $('text-size-select').addEventListener('change', (e) => {
    settings.textSize = e.target.value;
    document.body.classList.toggle('text-large', settings.textSize === 'large');
    document.body.classList.toggle('text-xlarge', settings.textSize === 'xlarge');
    persistSave();
  });
  $('high-contrast-toggle').addEventListener('change', (e) => {
    settings.contrast = e.target.checked;
    document.body.classList.toggle('high-contrast', settings.contrast);
    persistSave();
  });
  document.addEventListener('keydown', onKeyDown);
  if (renderer) {
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
  }
}

function boot() {
  applySettings();
  const ok = initThree();
  bindUi();
  buildLevelGrid();
  if (ok) {
    // Deep link: ?mill=N starts that day (if unlocked, or with
    // ?unlock=1); otherwise the menu demo runs behind the panels.
    if (urlMill && urlMill >= 1 && urlMill <= LEVELS.length && urlMill <= save.unlocked) {
      startLevelById(urlMill);
    } else {
      showScreen('menu');
      startDemoLevel(1);
    }
  } else {
    showScreen('menu');
  }
  requestAnimationFrame(animate);
}

boot();
