// Papaya Panic GP — Coconut Coast Kart Cup
// An original top-down kart racer: 8 karts, 3 laps around a papaya-shaped
// island circuit, item crates (chili boost, coconut shot, banana peel,
// soap-bubble shield), drift boost, boost pads, live standings and a minimap.
// Plain canvas 2D + WebAudio, no libraries, no network. Keyboard and mouse.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let W = 1280, H = 720, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize); resize();

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';
let seed = (parseInt(params.get('seed') || '7', 10) >>> 0) || 7;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
const TAU = Math.PI * 2;

// ---------- track: a closed papaya-loop spline, sampled to a centerline ----------
const CONTROL = [
  [0, -980], [520, -900], [880, -560], [760, -140], [1020, 220], [820, 640],
  [340, 860], [-80, 700], [-520, 900], [-940, 560], [-780, 60], [-1020, -380], [-560, -820],
];
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}
const CENTER = [];
for (let i = 0; i < CONTROL.length; i++) {
  const p0 = CONTROL[(i - 1 + CONTROL.length) % CONTROL.length];
  const p1 = CONTROL[i], p2 = CONTROL[(i + 1) % CONTROL.length], p3 = CONTROL[(i + 2) % CONTROL.length];
  for (let s = 0; s < 24; s++) { const [x, y] = catmull(p0, p1, p2, p3, s / 24); CENTER.push({ x, y }); }
}
const N = CENTER.length;               // 312 samples
const TRACK_W = 168;                   // asphalt width
for (let i = 0; i < N; i++) {
  const a = CENTER[(i - 1 + N) % N], b = CENTER[(i + 1) % N];
  CENTER[i].ang = Math.atan2(b.y - a.y, b.x - a.x);
  CENTER[i].nx = -Math.sin(CENTER[i].ang); CENTER[i].ny = Math.cos(CENTER[i].ang);
}
function nearestIdx(x, y, hint) {
  let best = hint, bd = 1e18;
  for (let d = -40; d <= 40; d++) {
    const i = ((hint + d) % N + N) % N;
    const dx = CENTER[i].x - x, dy = CENTER[i].y - y, q = dx * dx + dy * dy;
    if (q < bd) { bd = q; best = i; }
  }
  return best;
}
function distToCenter(x, y, i) { const dx = CENTER[i].x - x, dy = CENTER[i].y - y; return Math.hypot(dx, dy); }

// decorations: palms, huts, rocks, flowers placed off-track deterministically
const DECOR = [];
for (let i = 0; i < 260; i++) {
  const idx = Math.floor(rnd() * N), side = rnd() < 0.5 ? -1 : 1;
  const off = TRACK_W / 2 + 46 + rnd() * 340;
  const c = CENTER[idx];
  DECOR.push({ x: c.x + c.nx * off * side, y: c.y + c.ny * off * side, kind: rnd(), s: 0.7 + rnd() * 0.9, rot: rnd() * TAU });
}
// item crate rows + boost pads at fixed centerline stations
const CRATE_STATIONS = [26, 92, 158, 224, 282];
const PAD_STATIONS = [58, 128, 196, 258];
let crates = [], pads = [];
function resetPickups() {
  crates = [];
  for (const st of CRATE_STATIONS) for (const off of [-52, 0, 52]) {
    const c = CENTER[st];
    crates.push({ x: c.x + c.nx * off, y: c.y + c.ny * off, taken: 0, spin: rnd() * TAU });
  }
  pads = PAD_STATIONS.map(st => ({ idx: st, x: CENTER[st].x, y: CENTER[st].y, ang: CENTER[st].ang }));
}
resetPickups();

// ---------- racers ----------
const RACERS = [
  { name: 'YOU · PINA', body: '#ffcf3f', trim: '#e4572e', helmet: '#fff3d6' },
  { name: 'MANGO MIO', body: '#ff8c42', trim: '#7c2d12', helmet: '#ffe8d6' },
  { name: 'KIWI KAI', body: '#7bc950', trim: '#1d4d1f', helmet: '#eaffea' },
  { name: 'PLUM PIA', body: '#9b5de5', trim: '#3a0ca3', helmet: '#f1e6ff' },
  { name: 'LIME LULU', body: '#c6f16d', trim: '#386641', helmet: '#fbffe8' },
  { name: 'COCO CHAI', body: '#b08968', trim: '#5e503f', helmet: '#fff1e0' },
  { name: 'BERRY BO', body: '#ef476f', trim: '#7f1d3a', helmet: '#ffe5ec' },
  { name: 'MELON MO', body: '#06d6a0', trim: '#04594a', helmet: '#e0fff4' },
];
const ITEMS = ['chili', 'coconut', 'peel', 'bubble'];
const ITEM_LABEL = { chili: 'CHILI BOOST', coconut: 'COCONUT SHOT', peel: 'BANANA PEEL', bubble: 'BUBBLE SHIELD' };
let karts = [], projectiles = [], peels = [], particles = [], floaters = [];
let state = 'title';           // title | countdown | race | finish
let countdown = 0, raceTime = 0, lastLapTime = 0, bestLap = 0, finishOrder = [];
let banner = '', bannerT = 0, shake = 0, cam = { x: 0, y: 0, zoom: 1 };
const LAPS = 3;

function gridSlot(slot) {
  // two columns behind the start line (station 0), staggered
  const row = Math.floor(slot / 2), col = slot % 2;
  const idx = ((N - 6 - row * 5) % N + N) % N, c = CENTER[idx];
  const off = col === 0 ? -38 : 38;
  return { x: c.x + c.nx * off, y: c.y + c.ny * off, ang: c.ang, idx };
}
function makeKarts() {
  karts = RACERS.map((r, i) => {
    const slot = i === 0 ? 5 : i <= 5 ? i - 1 : i; // player starts 6th, AI fill the rest
    const g = gridSlot(slot);
    return {
      ...r, id: i, x: g.x, y: g.y, ang: g.ang, vx: 0, vy: 0, speed: 0,
      idx: g.idx, progress: -6 - Math.floor(slot / 2) * 5 - (slot % 2) * 0.5,
      lap: 1, item: null, itemRoll: 0, boost: 0, spin: 0, shield: 0,
      drift: 0, driftCharge: 0, finished: 0, finishTime: 0,
      skill: 0.90 + rnd() * 0.13, lane: (rnd() - 0.5) * 90, wobble: rnd() * TAU,
    };
  });
  projectiles = []; peels = []; particles = []; floaters = []; finishOrder = [];
}
makeKarts();
const player = () => karts[0];
function standings() { return [...karts].sort((a, b) => (b.finished ? 1e9 - b.finishTime : b.progress) - (a.finished ? 1e9 - a.finishTime : a.progress)); }
function playerPos() { return standings().indexOf(player()) + 1; }

// ---------- input ----------
const keys = {};
let mouseSteer = 0, mouseDown = false;
window.addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'Space') useItem(player());
  if (e.code === 'KeyM') muted = !muted;
  if (e.code === 'KeyR' && state !== 'title') startRace();
  if ((e.code === 'Enter' || e.code === 'Space') && (state === 'title' || state === 'finish')) startRace();
  initAudio();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
canvas.addEventListener('pointermove', e => { mouseSteer = clamp((e.clientX / W - 0.5) * 2.4, -1, 1); });
canvas.addEventListener('pointerdown', e => {
  initAudio(); mouseDown = true;
  if (state === 'title' || state === 'finish') startRace();
  else if (e.clientY > H * 0.72 && e.clientX > W * 0.78) useItem(player());
});
window.addEventListener('pointerup', () => { mouseDown = false; });
const down = (...codes) => codes.some(c => keys[c]);

// ---------- tiny WebAudio synth ----------
let AC = null, muted = false, engineOsc = null, engineGain = null;
function initAudio() {
  if (AC || SHOT) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 60;
    const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520;
    engineGain = AC.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(f).connect(engineGain).connect(AC.destination); engineOsc.start();
  } catch (e) { AC = null; }
}
function beep(freq, dur, type = 'square', vol = 0.06, slide = 0) {
  if (!AC || muted) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  count: last => beep(last ? 880 : 440, last ? 0.5 : 0.18, 'square', 0.08),
  pickup: () => { beep(660, 0.09); setTimeout(() => beep(990, 0.12), 70); },
  boost: () => beep(300, 0.45, 'sawtooth', 0.07, 700),
  hit: () => beep(160, 0.3, 'square', 0.09, -90),
  lap: () => { beep(784, 0.14); setTimeout(() => beep(1047, 0.22), 120); },
  fanfare: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.32, 'triangle', 0.09), i * 140)),
};

// ---------- race flow ----------
function startRace() {
  seed = 7; makeKarts(); resetPickups();
  state = 'countdown'; countdown = 3.999; raceTime = 0; lastLapTime = 0; bestLap = 0;
  banner = ''; statusEl.textContent = 'Race starting. Three laps, eight karts.';
}
function useItem(k) {
  if (state !== 'race' || !k.item || k.spin > 0 || k.itemRoll > 0) return;
  const it = k.item; k.item = null;
  if (it === 'chili') { k.boost = Math.max(k.boost, 1.6); if (k.id === 0) sfx.boost(); }
  if (it === 'bubble') { k.shield = 6; }
  if (it === 'peel') peels.push({ x: k.x - Math.cos(k.ang) * 34, y: k.y - Math.sin(k.ang) * 34, owner: k.id, age: 0 });
  if (it === 'coconut') projectiles.push({
    x: k.x + Math.cos(k.ang) * 30, y: k.y + Math.sin(k.ang) * 30,
    vx: Math.cos(k.ang) * 620 + k.vx, vy: Math.sin(k.ang) * 620 + k.vy, owner: k.id, life: 2.2,
  });
  if (k.id === 0) floater(k.x, k.y - 44, ITEM_LABEL[it] + '!', '#ffd166');
}
function floater(x, y, text, color) { floaters.push({ x, y, text, color, t: 0 }); }
function burst(x, y, n, color, spd = 160, life = 0.7, size = 5) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, s = spd * (0.3 + rnd());
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: life * (0.5 + rnd()), color, size: size * (0.5 + rnd()) });
  }
}
function hitKart(k, byItem) {
  if (k.shield > 0) { k.shield = 0; burst(k.x, k.y, 18, '#aef3ff', 200, 0.6, 5); if (k.id === 0) floater(k.x, k.y - 46, 'SHIELD SAVED YOU!', '#aef3ff'); return; }
  if (k.spin > 0) return;
  k.spin = 1.15; k.boost = 0; burst(k.x, k.y, 16, '#ffe66d', 190, 0.7, 6);
  if (k.id === 0) { shake = 9; sfx.hit(); floater(k.x, k.y - 46, byItem + ' GOT YOU!', '#ff6b6b'); }
}

// ---------- simulation ----------
function stepKart(k, dt, input) {
  const c = CENTER[k.idx];
  const off = distToCenter(k.x, k.y, k.idx) > TRACK_W / 2;
  const maxSpd = (off ? 175 : 385) * (k.id === 0 ? 1 : k.skill) + (k.boost > 0 ? 215 : 0);
  if (k.spin > 0) {
    k.spin -= dt; k.ang += dt * 11; k.speed = lerp(k.speed, 0, dt * 3.2);
  } else {
    const steerAuthority = clamp(Math.abs(k.speed) / 130, 0, 1) * (k.speed < 0 ? -1 : 1);
    const driftHeld = input.drift && Math.abs(input.steer) > 0.25 && k.speed > 210;
    if (driftHeld) {
      k.drift = input.steer > 0 ? 1 : -1;
      k.driftCharge = Math.min(1.6, k.driftCharge + dt);
      if (rnd() < 0.75) particles.push({ x: k.x - Math.cos(k.ang) * 16, y: k.y - Math.sin(k.ang) * 16, vx: -k.vx * 0.15, vy: -k.vy * 0.15, t: 0, life: 0.55, color: k.driftCharge > 0.9 ? '#ffb703' : '#e8f4f8', size: 7 });
    } else if (k.drift !== 0) {
      if (k.driftCharge > 0.55) { k.boost = Math.max(k.boost, 0.55 + k.driftCharge * 0.55); if (k.id === 0) { sfx.boost(); floater(k.x, k.y - 44, 'DRIFT BOOST!', '#ffb703'); } }
      k.drift = 0; k.driftCharge = 0;
    }
    k.ang += input.steer * (k.drift ? 2.55 : 1.95) * steerAuthority * dt;
    if (input.throttle) k.speed += (k.boost > 0 ? 430 : 315) * dt;
    else if (input.brake) k.speed -= 380 * dt;
    else k.speed = lerp(k.speed, 0, dt * 0.55);
    if (off && k.boost <= 0) k.speed = lerp(k.speed, Math.min(k.speed, maxSpd), dt * 2.4);
  }
  k.speed = clamp(k.speed, -120, Math.max(maxSpd, k.speed - 260 * dt));
  if (k.boost > 0) {
    k.boost -= dt;
    particles.push({ x: k.x - Math.cos(k.ang) * 24, y: k.y - Math.sin(k.ang) * 24, vx: -Math.cos(k.ang) * 190, vy: -Math.sin(k.ang) * 190, t: 0, life: 0.34, color: rnd() < 0.5 ? '#ff8500' : '#ffd166', size: 9 });
  }
  if (k.shield > 0) k.shield -= dt;
  const grip = k.drift ? 5.2 : 9.5;
  k.vx = lerp(k.vx, Math.cos(k.ang) * k.speed, Math.min(1, grip * dt));
  k.vy = lerp(k.vy, Math.sin(k.ang) * k.speed, Math.min(1, grip * dt));
  k.x += k.vx * dt; k.y += k.vy * dt;
  // progress tracking (unwrapped centerline index)
  const ni = nearestIdx(k.x, k.y, k.idx);
  let d = ni - k.idx; if (d > N / 2) d -= N; if (d < -N / 2) d += N;
  k.idx = ni; k.progress += d;
  const lapNow = clamp(Math.floor(k.progress / N) + 1, 1, LAPS + 1);
  if (lapNow > k.lap && state === 'race') {
    k.lap = lapNow;
    if (k.id === 0 && lapNow <= LAPS) {
      const lt = raceTime - lastLapTime; lastLapTime = raceTime;
      if (!bestLap || lt < bestLap) bestLap = lt;
      banner = lapNow === LAPS ? 'FINAL LAP!' : 'LAP ' + lapNow; bannerT = 2.2; sfx.lap();
    }
    if (lapNow > LAPS && !k.finished) {
      k.finished = finishOrder.length + 1; k.finishTime = raceTime; finishOrder.push(k);
      if (k.id === 0) endRace();
    }
  }
  // pickups
  if (state === 'race' && !k.item && k.itemRoll <= 0) for (const cr of crates) {
    if (cr.taken > 0) continue;
    if (Math.hypot(cr.x - k.x, cr.y - k.y) < 34) {
      cr.taken = 6; k.itemRoll = 0.85;
      k.item = ITEMS[Math.floor(rnd() * ITEMS.length)];
      if (k.id === 0) sfx.pickup();
      burst(cr.x, cr.y, 10, '#ffe66d', 130, 0.5, 4);
      break;
    }
  }
  if (k.itemRoll > 0) k.itemRoll -= dt;
  for (const p of pads) if (Math.hypot(p.x - k.x, p.y - k.y) < 52 && Math.abs(angDiff(k.ang, p.ang)) < 1.1) {
    if (k.boost < 0.65) { k.boost = 0.65; if (k.id === 0) sfx.boost(); }
  }
}
function aiInput(k, dt) {
  const ahead = CENTER[(k.idx + 13) % N];
  const tx = ahead.x + ahead.nx * (k.lane + Math.sin(raceTime * 0.5 + k.wobble) * 22);
  const ty = ahead.y + ahead.ny * (k.lane + Math.cos(raceTime * 0.4 + k.wobble) * 22);
  const want = Math.atan2(ty - k.y, tx - k.x);
  const diff = angDiff(want, k.ang);
  // gentle rubber-banding keeps the pack honest but beatable
  const gap = player().progress - k.progress;
  k.skill = clamp(k.skill + clamp(gap, -60, 60) * 0.000004, 0.88, 1.045);
  if (k.item && k.itemRoll <= 0 && rnd() < dt * 0.55) useItem(k);
  return { steer: clamp(diff * 2.1, -1, 1), throttle: Math.abs(diff) < 1.15, brake: Math.abs(diff) > 1.5 && k.speed > 240, drift: Math.abs(diff) > 0.62 && k.speed > 265 };
}
function playerInput() {
  let steer = 0;
  if (down('KeyA', 'ArrowLeft')) steer -= 1;
  if (down('KeyD', 'ArrowRight')) steer += 1;
  if (steer === 0 && mouseDown) steer = mouseSteer;
  return {
    steer,
    throttle: down('KeyW', 'ArrowUp') || (mouseDown && !down('KeyS', 'ArrowDown')),
    brake: down('KeyS', 'ArrowDown'),
    drift: down('ShiftLeft', 'ShiftRight'),
  };
}
function endRace() {
  state = 'finish';
  const pos = player().finished || playerPos();
  banner = pos === 1 ? 'YOU WIN THE PAPAYA CUP!' : 'FINISHED ' + pos + ordinal(pos) + ' OF 8';
  bannerT = 99; sfx.fanfare();
  burst(player().x, player().y, 90, '#ffd166', 330, 1.4, 6);
  burst(player().x, player().y, 60, '#06d6a0', 260, 1.2, 5);
  statusEl.textContent = banner;
}
function ordinal(n) { return n === 1 ? 'ST' : n === 2 ? 'ND' : n === 3 ? 'RD' : 'TH'; }
function fmtTime(t) {
  if (!t && t !== 0) return '--:--.-';
  const m = Math.floor(t / 60), s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}
function update(dt) {
  if (state === 'countdown') {
    const before = Math.ceil(countdown);
    countdown -= dt;
    const after = Math.ceil(countdown);
    if (after !== before && after >= 0) sfx.count(after === 0);
    if (countdown <= 0) { state = 'race'; banner = 'GO!'; bannerT = 1.1; }
  }
  if (state === 'race' || state === 'finish') {
    if (state === 'race') raceTime += dt;
    for (const k of karts) {
      const input = state === 'finish' && k.id === 0 ? aiInput(k, dt) : k.id === 0 ? playerInput() : aiInput(k, dt);
      stepKart(k, dt, input);
    }
    // kart-vs-kart soft bumps
    for (let i = 0; i < karts.length; i++) for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d > 0 && d < 40) {
        const push = (40 - d) / 2, ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
        const slower = a.speed < b.speed ? a : b; slower.speed *= 0.94;
      }
    }
    for (const cr of crates) if (cr.taken > 0) cr.taken -= dt;
    projectiles = projectiles.filter(p => {
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      for (const k of karts) if (k.id !== p.owner && Math.hypot(k.x - p.x, k.y - p.y) < 30) { hitKart(k, 'COCONUT'); return false; }
      return p.life > 0;
    });
    peels = peels.filter(p => {
      p.age += dt;
      for (const k of karts) if (p.age > 0.6 && Math.hypot(k.x - p.x, k.y - p.y) < 27) { hitKart(k, 'BANANA PEEL'); return false; }
      return p.age < 25;
    });
  }
  particles = particles.filter(p => { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; return p.t < p.life; });
  floaters = floaters.filter(f => { f.t += dt; f.y -= 34 * dt; return f.t < 1.5; });
  if (bannerT > 0 && bannerT < 90) bannerT -= dt;
  shake = Math.max(0, shake - dt * 26);
  const p = player();
  const lookX = p.x + Math.cos(p.ang) * 90, lookY = p.y + Math.sin(p.ang) * 90;
  cam.x = lerp(cam.x, lookX, Math.min(1, dt * 4.5));
  cam.y = lerp(cam.y, lookY, Math.min(1, dt * 4.5));
  cam.zoom = lerp(cam.zoom, clamp(Math.min(W, H) / 780, 0.62, 1.12) * (p.boost > 0 ? 0.94 : 1), Math.min(1, dt * 2));
  if (AC && engineGain && !muted) {
    engineGain.gain.value = state === 'race' ? 0.018 + Math.abs(p.speed) / 9000 : 0.006;
    engineOsc.frequency.value = 55 + Math.abs(p.speed) * 0.34 + (p.boost > 0 ? 40 : 0);
  } else if (engineGain) engineGain.gain.value = 0;
}

// ---------- drawing ----------
function pathCenter(scaleW = 1) {
  ctx.beginPath();
  for (let i = 0; i <= N; i++) { const c = CENTER[i % N]; i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y); }
  ctx.closePath();
}
function drawWorld(t) {
  // ocean
  const g = ctx.createRadialGradient(cam.x, cam.y, 200, cam.x, cam.y, 1600);
  g.addColorStop(0, '#1282a2'); g.addColorStop(0.6, '#0a5e7d'); g.addColorStop(1, '#073b4c');
  ctx.fillStyle = g; ctx.fillRect(cam.x - W, cam.y - H, W * 2, H * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 3;
  for (let i = 0; i < 26; i++) {
    const wx = ((i * 613) % 2600) - 1300, wy = ((i * 389) % 2200) - 1100;
    ctx.beginPath(); ctx.arc(wx, wy, 60 + (i % 5) * 26, t * 0.3 + i, t * 0.3 + i + 1.7); ctx.stroke();
  }
  // island: sand rim then grass, as fat strokes under the asphalt
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  pathCenter(); ctx.strokeStyle = '#f2d492'; ctx.lineWidth = TRACK_W + 300; ctx.stroke();
  pathCenter(); ctx.strokeStyle = '#57a773'; ctx.lineWidth = TRACK_W + 215; ctx.stroke();
  pathCenter(); ctx.strokeStyle = '#4c9568'; ctx.lineWidth = TRACK_W + 150; ctx.stroke();
  // infield lagoon + papaya grove mound
  ctx.fillStyle = '#2ec4b6';
  ctx.beginPath(); ctx.ellipse(-60, -60, 330, 210, 0.4, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(-130, -120, 170, 70, 0.4, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3d8b5f';
  ctx.beginPath(); ctx.ellipse(180, 330, 240, 130, -0.3, 0, TAU); ctx.fill();
  // kerbs: alternating red/white dashes just outside the asphalt
  for (const side of [-1, 1]) {
    for (let i = 0; i < N; i += 2) {
      const c = CENTER[i], c2 = CENTER[(i + 2) % N];
      ctx.strokeStyle = (i / 2) % 2 ? '#e63946' : '#f8f9fa'; ctx.lineWidth = 17;
      ctx.beginPath();
      ctx.moveTo(c.x + c.nx * (TRACK_W / 2 + 7) * side, c.y + c.ny * (TRACK_W / 2 + 7) * side);
      ctx.lineTo(c2.x + c2.nx * (TRACK_W / 2 + 7) * side, c2.y + c2.ny * (TRACK_W / 2 + 7) * side);
      ctx.stroke();
    }
  }
  // asphalt with subtle two-tone + center dashes
  pathCenter(); ctx.strokeStyle = '#3d405b'; ctx.lineWidth = TRACK_W; ctx.stroke();
  pathCenter(); ctx.strokeStyle = '#454a68'; ctx.lineWidth = TRACK_W - 26; ctx.stroke();
  ctx.setLineDash([34, 40]); pathCenter();
  ctx.strokeStyle = 'rgba(255,241,214,0.75)'; ctx.lineWidth = 6; ctx.stroke(); ctx.setLineDash([]);
  // start/finish checkers across the road at station 0
  const s0 = CENTER[0];
  ctx.save(); ctx.translate(s0.x, s0.y); ctx.rotate(s0.ang);
  for (let r = 0; r < 3; r++) for (let col = 0; col < 12; col++) {
    ctx.fillStyle = (r + col) % 2 ? '#14141c' : '#ffffff';
    ctx.fillRect(-13 + r * 13, -TRACK_W / 2 + col * (TRACK_W / 12), 13, TRACK_W / 12);
  }
  // gantry posts + banner
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(-9, -TRACK_W / 2 - 46, 18, 46); ctx.fillRect(-9, TRACK_W / 2, 18, 46);
  ctx.fillStyle = '#ff8500'; ctx.fillRect(-16, -TRACK_W / 2 - 58, 32, TRACK_W + 116);
  ctx.save(); ctx.rotate(Math.PI / 2); ctx.fillStyle = '#fff8e7';
  ctx.font = '900 30px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('PAPAYA PANIC GP', 0, 11); ctx.restore();
  ctx.restore();
  drawDecor(t);
  // boost pads
  for (const p of pads) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.ang);
    ctx.fillStyle = 'rgba(255,133,0,0.85)';
    ctx.beginPath(); ctx.roundRect(-34, -46, 68, 92, 12); ctx.fill();
    ctx.strokeStyle = '#fff3d6'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    for (const ox of [-16, 6]) { ctx.beginPath(); ctx.moveTo(ox - 12, -26); ctx.lineTo(ox + 12, 0); ctx.lineTo(ox - 12, 26); ctx.stroke(); }
    ctx.restore();
  }
  // item crates: glowing gift boxes with a question mark
  for (const cr of crates) {
    if (cr.taken > 0) continue;
    const bob = Math.sin(t * 3.2 + cr.spin) * 4;
    ctx.save(); ctx.translate(cr.x, cr.y + bob); ctx.rotate(Math.sin(t * 1.6 + cr.spin) * 0.22);
    ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 22;
    const cg = ctx.createLinearGradient(-20, -20, 20, 20);
    cg.addColorStop(0, '#ffe66d'); cg.addColorStop(1, '#ff8500');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.roundRect(-20, -20, 40, 40, 9); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#7c2d12'; ctx.font = '900 27px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', 0, 2);
    ctx.restore();
  }
  for (const p of peels) drawPeel(p.x, p.y, t);
  for (const p of projectiles) {
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(4, 8, 15, 7, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#6f4e37'; ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.fill();
    ctx.fillStyle = '#8a6642'; ctx.beginPath(); ctx.arc(-4, -5, 8, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3d2b1f';
    for (const [dx, dy] of [[-4, -3], [4, -3], [0, 4]]) { ctx.beginPath(); ctx.arc(dx, dy, 2.6, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
}
function drawPeel(x, y, t) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 2 + x) * 0.2);
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(3, 7, 17, 7, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  for (const a of [-0.9, -0.3, 0.35, 0.95]) {
    ctx.beginPath(); ctx.moveTo(0, 4);
    ctx.quadraticCurveTo(Math.sin(a) * 16, -8, Math.sin(a) * 24, -18 + Math.abs(a) * 9); ctx.stroke();
  }
  ctx.fillStyle = '#8a6d00'; ctx.fillRect(-3, 2, 6, 8);
  ctx.restore();
}
function drawDecor(t) {
  for (const d of DECOR) {
    if (Math.abs(d.x - cam.x) > W / cam.zoom + 160 || Math.abs(d.y - cam.y) > H / cam.zoom + 160) continue;
    ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.rot); ctx.scale(d.s, d.s);
    if (d.kind < 0.52) {          // palm
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(10, 12, 30, 13, 0.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#8a6642'; ctx.lineWidth = 8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.quadraticCurveTo(6, -12, 14, -26); ctx.stroke();
      ctx.strokeStyle = '#2d9d5f'; ctx.lineWidth = 7;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + Math.sin(t * 1.3 + d.rot) * 0.05;
        ctx.beginPath(); ctx.moveTo(14, -26);
        ctx.quadraticCurveTo(14 + Math.cos(a) * 26, -26 + Math.sin(a) * 20 - 8, 14 + Math.cos(a) * 44, -26 + Math.sin(a) * 34 + 8);
        ctx.stroke();
      }
      ctx.fillStyle = '#6f4e37';
      for (const [dx, dy] of [[8, -20], [20, -18], [14, -13]]) { ctx.beginPath(); ctx.arc(dx, dy, 5, 0, TAU); ctx.fill(); }
    } else if (d.kind < 0.68) {   // beach hut
      ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(-24, -8, 56, 40);
      ctx.fillStyle = '#f4e1c1'; ctx.fillRect(-26, -18, 52, 40);
      ctx.fillStyle = '#c1443c'; ctx.beginPath(); ctx.moveTo(-32, -16); ctx.lineTo(0, -42); ctx.lineTo(32, -16); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5e503f'; ctx.fillRect(-7, -2, 14, 24);
      ctx.fillStyle = '#ffd166'; ctx.fillRect(12, -8, 10, 10);
    } else if (d.kind < 0.84) {   // rock
      ctx.fillStyle = '#8d99ae';
      ctx.beginPath(); ctx.moveTo(-24, 14); ctx.lineTo(-12, -16); ctx.lineTo(10, -22); ctx.lineTo(26, 6); ctx.lineTo(16, 16); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#aeb8c6'; ctx.beginPath(); ctx.moveTo(-12, -16); ctx.lineTo(10, -22); ctx.lineTo(8, 2); ctx.lineTo(-14, 4); ctx.closePath(); ctx.fill();
    } else {                      // flower patch
      for (let i = 0; i < 6; i++) {
        const fx = Math.cos(i * 2.4 + d.rot) * 16, fy = Math.sin(i * 2.4) * 12;
        ctx.fillStyle = ['#ff70a6', '#ffd670', '#ff9770'][i % 3];
        ctx.beginPath(); ctx.arc(fx, fy, 5.5, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff8e7'; ctx.beginPath(); ctx.arc(fx, fy, 2.2, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  }
}
function drawKart(k, t) {
  ctx.save(); ctx.translate(k.x, k.y);
  ctx.fillStyle = 'rgba(0,0,0,0.30)'; ctx.beginPath(); ctx.ellipse(5, 10, 30, 17, k.ang, 0, TAU); ctx.fill();
  ctx.rotate(k.ang + (k.drift ? k.drift * 0.34 : 0));
  // wheels
  ctx.fillStyle = '#191922';
  for (const [wx, wy] of [[15, -19], [15, 13], [-17, -20], [-17, 14]]) { ctx.beginPath(); ctx.roundRect(wx, wy, 15, 8, 3); ctx.fill(); }
  ctx.fillStyle = '#c9ced6';
  for (const [wx, wy] of [[19, -17], [19, 15], [-13, -18], [-13, 16]]) { ctx.beginPath(); ctx.arc(wx, wy, 3, 0, TAU); ctx.fill(); }
  // body: rounded nose, side pods, rear wing
  const bg = ctx.createLinearGradient(-26, 0, 30, 0);
  bg.addColorStop(0, k.trim); bg.addColorStop(0.45, k.body); bg.addColorStop(1, k.body);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(32, 0); ctx.quadraticCurveTo(30, -13, 12, -15); ctx.lineTo(-14, -17);
  ctx.quadraticCurveTo(-27, -16, -27, -7); ctx.lineTo(-27, 7);
  ctx.quadraticCurveTo(-27, 16, -14, 17); ctx.lineTo(12, 15); ctx.quadraticCurveTo(30, 13, 32, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,20,28,0.45)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = k.trim;
  ctx.beginPath(); ctx.roundRect(-34, -19, 9, 38, 3); ctx.fill();            // rear wing
  ctx.beginPath(); ctx.roundRect(6, -19, 17, 7, 3); ctx.fill();
  ctx.beginPath(); ctx.roundRect(6, 12, 17, 7, 3); ctx.fill();
  ctx.fillStyle = '#fff8e7'; ctx.beginPath(); ctx.arc(17, 0, 7.5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#14141c'; ctx.font = '900 10px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(k.id + 1), 17, 0.5);
  // seat + driver: suit, arms to wheel, helmet with visor
  ctx.fillStyle = '#23232e'; ctx.beginPath(); ctx.roundRect(-16, -11, 19, 22, 6); ctx.fill();
  ctx.strokeStyle = k.trim; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-4, -8); ctx.lineTo(7, -5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-4, 8); ctx.lineTo(7, 5); ctx.stroke();
  ctx.strokeStyle = '#14141c'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.arc(9, 0, 6, -1.2, 1.2); ctx.stroke();
  ctx.fillStyle = k.helmet; ctx.beginPath(); ctx.arc(-6, 0, 10.5, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(20,20,28,0.35)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = k.body; ctx.beginPath(); ctx.arc(-6, 0, 10.5, -0.65, 0.65); ctx.lineTo(-6, 0); ctx.fill();
  ctx.fillStyle = '#17324f'; ctx.beginPath(); ctx.roundRect(0, -6.5, 6, 13, 3); ctx.fill();
  if (k.spin > 0) {
    ctx.fillStyle = '#ffe66d'; ctx.font = '900 17px system-ui, sans-serif';
    for (let i = 0; i < 3; i++) {
      const a = t * 7 + i * TAU / 3;
      ctx.fillText('★', Math.cos(a) * 24, Math.sin(a) * 17 - 14);
    }
  }
  ctx.restore();
  if (k.shield > 0) {
    ctx.save(); ctx.translate(k.x, k.y);
    ctx.strokeStyle = 'rgba(174,243,255,0.9)'; ctx.lineWidth = 3.5;
    ctx.fillStyle = 'rgba(174,243,255,0.16)';
    ctx.beginPath(); ctx.arc(0, 0, 40 + Math.sin(t * 5) * 2.5, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, 34, -2.4, -1.5); ctx.stroke();
    ctx.restore();
  }
  // name tag
  ctx.save(); ctx.translate(k.x, k.y - 40);
  ctx.font = '800 12.5px system-ui, sans-serif'; ctx.textAlign = 'center';
  const w = ctx.measureText(k.name).width + 14;
  ctx.fillStyle = k.id === 0 ? 'rgba(255,133,0,0.92)' : 'rgba(10,25,38,0.72)';
  ctx.beginPath(); ctx.roundRect(-w / 2, -11, w, 20, 10); ctx.fill();
  ctx.fillStyle = '#fff8e7'; ctx.textBaseline = 'middle'; ctx.fillText(k.name, 0, 0);
  if (k.id === 0) { ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.moveTo(-7, 13); ctx.lineTo(7, 13); ctx.lineTo(0, 22); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}

function panel(x, y, w, h, r = 16) {
  ctx.fillStyle = 'rgba(7,32,46,0.78)';
  ctx.strokeStyle = 'rgba(255,209,102,0.55)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.stroke();
}
function drawItemIcon(cx, cy, s, item, t) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  if (item === 'chili') {
    ctx.rotate(0.5 + Math.sin(t * 4) * 0.08);
    ctx.fillStyle = '#e63946';
    ctx.beginPath(); ctx.moveTo(-4, -16); ctx.quadraticCurveTo(18, -4, 8, 18);
    ctx.quadraticCurveTo(2, 24, -2, 16); ctx.quadraticCurveTo(6, 2, -8, -10); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#2d9d5f'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-5, -14); ctx.quadraticCurveTo(-12, -22, -4, -25); ctx.stroke();
  } else if (item === 'coconut') {
    ctx.fillStyle = '#6f4e37'; ctx.beginPath(); ctx.arc(0, 2, 19, 0, TAU); ctx.fill();
    ctx.fillStyle = '#8a6642'; ctx.beginPath(); ctx.arc(-6, -5, 10, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3d2b1f';
    for (const [dx, dy] of [[-5, -2], [6, -2], [0, 7]]) { ctx.beginPath(); ctx.arc(dx, dy, 3.2, 0, TAU); ctx.fill(); }
  } else if (item === 'peel') {
    ctx.translate(0, 8); drawPeel(0, 0, t);
  } else if (item === 'bubble') {
    ctx.strokeStyle = '#aef3ff'; ctx.lineWidth = 4;
    ctx.fillStyle = 'rgba(174,243,255,0.22)';
    ctx.beginPath(); ctx.arc(0, 0, 21, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(0, 0, 16, -2.5, -1.6); ctx.stroke();
  }
  ctx.restore();
}
function drawMinimap() {
  const mw = 196, mh = 196, mx = W - mw - 18, my = 18;
  panel(mx, my, mw, mh, 18);
  ctx.save(); ctx.translate(mx + mw / 2, my + mh / 2); ctx.scale(0.082, 0.082);
  pathCenter(); ctx.strokeStyle = '#f2d492'; ctx.lineWidth = 300; ctx.stroke();
  pathCenter(); ctx.strokeStyle = '#3d405b'; ctx.lineWidth = TRACK_W; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.fillRect(CENTER[0].x - 26, CENTER[0].y - 26, 52, 52);
  for (const k of [...karts].reverse()) {
    ctx.fillStyle = k.body; ctx.strokeStyle = k.id === 0 ? '#ffffff' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = k.id === 0 ? 20 : 10;
    ctx.beginPath(); ctx.arc(k.x, k.y, k.id === 0 ? 52 : 42, 0, TAU); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#ffe9bd'; ctx.font = '800 12px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('COCONUT COAST', mx + mw / 2, my + mh - 9);
}
function drawHUD(t) {
  const p = player(), pos = playerPos();
  // position + lap, top-left
  panel(18, 18, 218, 118);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffd166'; ctx.font = '900 54px system-ui, sans-serif';
  const posText = pos + ordinal(pos);
  ctx.fillText(posText, 34, 80);
  const posW = ctx.measureText(posText).width;
  ctx.fillStyle = '#fff8e7'; ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillText('of 8 karts', 44 + posW, 80);
  ctx.fillStyle = '#aef3ff'; ctx.font = '900 25px system-ui, sans-serif';
  ctx.fillText('LAP ' + clamp(p.lap, 1, LAPS) + ' / ' + LAPS, 34, 118);
  // lap pips
  for (let i = 0; i < LAPS; i++) {
    ctx.fillStyle = i < p.lap - 1 ? '#06d6a0' : i === p.lap - 1 ? '#ffd166' : 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(168 + i * 24, 110, 8, 0, TAU); ctx.fill();
  }
  // clock under position
  panel(18, 148, 218, 62);
  ctx.fillStyle = '#fff8e7'; ctx.font = '900 27px ui-monospace, monospace';
  ctx.fillText(fmtTime(raceTime), 34, 180);
  ctx.fillStyle = '#b8d8e8'; ctx.font = '700 13.5px system-ui, sans-serif';
  ctx.fillText('BEST LAP ' + (bestLap ? fmtTime(bestLap) : '--:--.-'), 34, 201);
  // standings, left below clock
  panel(18, 222, 218, 8 * 27 + 16);
  standings().forEach((k, i) => {
    const y = 222 + 30 + i * 27;
    if (k.id === 0) { ctx.fillStyle = 'rgba(255,133,0,0.35)'; ctx.beginPath(); ctx.roundRect(26, y - 18, 202, 24, 8); ctx.fill(); }
    ctx.fillStyle = k.body; ctx.beginPath(); ctx.arc(46, y - 6, 8, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff8e7'; ctx.font = (k.id === 0 ? '900 ' : '700 ') + '14.5px system-ui, sans-serif';
    ctx.fillText((i + 1) + '. ' + k.name, 62, y);
    ctx.textAlign = 'right'; ctx.fillStyle = '#b8d8e8'; ctx.font = '700 12.5px system-ui, sans-serif';
    ctx.fillText(k.finished ? 'FIN' : 'L' + clamp(k.lap, 1, LAPS), 222, y); ctx.textAlign = 'left';
  });
  drawMinimap();
  // speedometer, bottom-right
  const sx = W - 118, sy = H - 108;
  panel(sx - 78, sy - 72, 170, 128, 20);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 10; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(sx, sy + 12, 54, Math.PI * 0.85, Math.PI * 2.15); ctx.stroke();
  const frac = clamp(Math.abs(p.speed) / 620, 0, 1);
  ctx.strokeStyle = p.boost > 0 ? '#ff8500' : '#06d6a0';
  ctx.beginPath(); ctx.arc(sx, sy + 12, 54, Math.PI * 0.85, Math.PI * (0.85 + 1.3 * frac)); ctx.stroke();
  ctx.fillStyle = '#fff8e7'; ctx.font = '900 36px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(Math.abs(p.speed) * 0.32)), sx, sy + 24);
  ctx.fillStyle = '#b8d8e8'; ctx.font = '800 12px system-ui, sans-serif';
  ctx.fillText(p.boost > 0 ? 'BOOST! km/h' : 'km/h', sx, sy + 44);
  // item slot, bottom-left
  panel(18, H - 138, 150, 120, 20);
  ctx.fillStyle = '#ffe9bd'; ctx.font = '900 13px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('ITEM · SPACE', 93, H - 114);
  if (p.itemRoll > 0) {
    drawItemIcon(93, H - 72, 1.15, ITEMS[Math.floor(t * 11) % 4], t);
    ctx.fillStyle = '#aef3ff'; ctx.font = '800 13px system-ui, sans-serif'; ctx.fillText('ROLLING…', 93, H - 30);
  } else if (p.item) {
    drawItemIcon(93, H - 74, 1.25, p.item, t);
    ctx.fillStyle = '#ffd166'; ctx.font = '900 14.5px system-ui, sans-serif';
    ctx.fillText(ITEM_LABEL[p.item], 93, H - 30);
  } else {
    ctx.fillStyle = 'rgba(255,248,231,0.4)'; ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillText('?', 93, H - 58);
    ctx.font = '700 12.5px system-ui, sans-serif'; ctx.fillText('hit a ? crate', 93, H - 30);
  }
  if (p.shield > 0) { ctx.fillStyle = '#aef3ff'; ctx.font = '900 14px system-ui, sans-serif'; ctx.fillText('🫧 SHIELD ' + p.shield.toFixed(0) + 's', 93, H - 148); }
  // controls strip, bottom-center
  ctx.fillStyle = 'rgba(7,32,46,0.66)';
  ctx.beginPath(); ctx.roundRect(W / 2 - 330, H - 44, 660, 32, 16); ctx.fill();
  ctx.fillStyle = '#e8f4f8'; ctx.font = '700 14.5px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('W/↑ drive · A D steer · S brake · SHIFT drift-boost · SPACE item · mouse hold = drive+steer · R restart · M mute', W / 2, H - 23);
  ctx.textAlign = 'left';
}
function bigBanner(text, sub, color = '#ffd166') {
  ctx.save(); ctx.textAlign = 'center';
  ctx.font = '900 76px system-ui, sans-serif';
  ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(60,25,0,0.85)';
  ctx.strokeText(text, W / 2, H * 0.30);
  ctx.fillStyle = color; ctx.fillText(text, W / 2, H * 0.30);
  if (sub) {
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.lineWidth = 7; ctx.strokeText(sub, W / 2, H * 0.30 + 46);
    ctx.fillStyle = '#fff8e7'; ctx.fillText(sub, W / 2, H * 0.30 + 46);
  }
  ctx.restore();
}
function drawTitle(t) {
  ctx.fillStyle = 'rgba(4,24,36,0.45)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '900 92px system-ui, sans-serif';
  ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(60,25,0,0.9)';
  ctx.strokeText('PAPAYA PANIC GP', W / 2, 150);
  const tg = ctx.createLinearGradient(0, 70, 0, 160);
  tg.addColorStop(0, '#ffe66d'); tg.addColorStop(1, '#ff8500');
  ctx.fillStyle = tg; ctx.fillText('PAPAYA PANIC GP', W / 2, 150);
  ctx.font = '900 30px system-ui, sans-serif'; ctx.fillStyle = '#aef3ff';
  ctx.fillText('🥥  COCONUT COAST KART CUP · 8 KARTS · 3 LAPS  🌴', W / 2, 198);
  const bw = 760, bx = W / 2 - bw / 2, by = H - 252;
  panel(bx, by, bw, 168, 22);
  ctx.fillStyle = '#fff8e7'; ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillText('You start 6th on the grid. Drift the papaya loop, grab ? crates,', W / 2, by + 42);
  ctx.fillText('chili-boost past Mango Mio and cross the checkers first!', W / 2, by + 72);
  ITEMS.forEach((it, i) => {
    const cx = W / 2 - 270 + i * 180;
    drawItemIcon(cx, by + 112, 0.95, it, t);
    ctx.fillStyle = '#ffd166'; ctx.font = '900 13.5px system-ui, sans-serif';
    ctx.fillText(ITEM_LABEL[it], cx, by + 150);
  });
  const pulse = 1 + Math.sin(t * 4) * 0.035;
  ctx.save(); ctx.translate(W / 2, by - 42); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#06d6a0'; ctx.beginPath(); ctx.roundRect(-215, -30, 430, 58, 29); ctx.fill();
  ctx.fillStyle = '#04332a'; ctx.font = '900 27px system-ui, sans-serif';
  ctx.fillText('▶  CLICK OR PRESS ENTER TO RACE', 0, 9);
  ctx.restore();
}
function drawFinish(t) {
  ctx.fillStyle = 'rgba(4,24,36,0.42)'; ctx.fillRect(0, 0, W, H);
  const pos = player().finished || playerPos();
  bigBanner(pos === 1 ? '🏆 YOU WIN!' : 'FINISHED ' + pos + ordinal(pos),
    pos === 1 ? 'Papaya Cup champion — the coast is yours!' : 'The papaya loop bites back. Run it again!',
    pos === 1 ? '#ffe66d' : '#aef3ff');
  // podium of the current top three
  const top = standings().slice(0, 3);
  const heights = [150, 108, 82], order = [1, 0, 2];
  order.forEach((rankIdx, slot) => {
    const k = top[rankIdx]; if (!k) return;
    const x = W / 2 + (slot - 1) * 215, base = H - 128, h = heights[rankIdx];
    ctx.fillStyle = ['#ffd166', '#c9ced6', '#e0a370'][rankIdx];
    ctx.beginPath(); ctx.roundRect(x - 82, base - h, 164, h, 10); ctx.fill();
    ctx.fillStyle = 'rgba(20,20,28,0.75)'; ctx.font = '900 52px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(String(rankIdx + 1), x, base - h + 58);
    ctx.save(); ctx.translate(x, base - h - 46); ctx.scale(1.25, 1.25);
    const ghost = { ...k, x: 0, y: 0, ang: -Math.PI / 2, drift: 0, spin: 0, shield: 0 };
    drawKartAt(ghost, t); ctx.restore();
    ctx.fillStyle = '#fff8e7'; ctx.font = '900 17px system-ui, sans-serif';
    ctx.fillText(k.name, x, base + 30);
  });
  ctx.fillStyle = '#ffe9bd'; ctx.font = '800 19px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('Your time ' + fmtTime(player().finishTime || raceTime) + ' · best lap ' + (bestLap ? fmtTime(bestLap) : '--') + ' · press R or click to race again', W / 2, H - 44);
}
// drawKart reads k.x/k.y; this variant draws at the current transform origin
function drawKartAt(k, t) { const ox = k.x, oy = k.y; k.x = 0; k.y = 0; drawKart(k, t); k.x = ox; k.y = oy; }

let simT = 0;
function render() {
  const t = simT;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = '#073b4c'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2 + (rnd() - 0.5) * shake, H / 2 + (rnd() - 0.5) * shake);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  drawWorld(t);
  for (const p of particles) {
    ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const k of [...karts].sort((a, b) => a.y - b.y)) drawKart(k, t);
  for (const f of floaters) {
    ctx.globalAlpha = clamp(1.5 - f.t, 0, 1);
    ctx.font = '900 21px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(20,20,28,0.8)';
    ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  if (state !== 'title') drawHUD(t);
  if (state === 'title') drawTitle(t);
  if (state === 'countdown') {
    const n = Math.ceil(countdown);
    bigBanner(n > 0 ? String(n) : 'GO!', 'LAP 1 OF 3 · you start 6th — floor it on GO!', n > 0 ? '#fff8e7' : '#06d6a0');
    // start lights
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < 3 - n + 1 && n <= 3 ? '#e63946' : 'rgba(255,255,255,0.25)';
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(W / 2 - 52 + i * 52, H * 0.30 + 92, 17, 0, TAU); ctx.fill(); ctx.stroke();
    }
  }
  if (state === 'race' && bannerT > 0 && banner) bigBanner(banner, banner === 'FINAL LAP!' ? 'One more papaya loop — hold your line!' : '');
  if (state === 'finish') drawFinish(t);
}

// ---------- deterministic screenshot poses (real engine state, frozen) ----------
function place(k, station, off, lap, speed) {
  const idx = ((station % N) + N) % N, c = CENTER[idx];
  k.x = c.x + c.nx * off; k.y = c.y + c.ny * off; k.ang = c.ang;
  k.idx = idx; k.lap = lap; k.speed = speed;
  k.vx = Math.cos(c.ang) * speed; k.vy = Math.sin(c.ang) * speed;
  k.progress = (lap - 1) * N + (station > N / 2 ? station - N : station);
}
function pose(name) {
  seed = 7; makeKarts(); resetPickups(); particles = []; floaters = [];
  simT = 12.4;
  if (name === 'grid') {
    state = 'countdown'; countdown = 2.4; raceTime = 0;
    cam.x = player().x; cam.y = player().y - 60; cam.zoom = clamp(Math.min(W, H) / 860, 0.6, 1.0);
  } else if (name === 'race') {
    state = 'race'; raceTime = 74.6; bestLap = 36.2; lastLapTime = 38.4;
    // lap 2, player 3rd and chili-boosting past the crate row at station 92
    place(karts[1], 104, -30, 2, 360); place(karts[3], 100, 34, 2, 350);
    place(player(), 95, -6, 2, 470); player().boost = 1.1; player().item = 'coconut';
    place(karts[6], 88, 40, 2, 340); place(karts[2], 84, -44, 2, 335);
    place(karts[4], 78, 12, 2, 325); place(karts[5], 72, -20, 2, 315); place(karts[7], 66, 30, 2, 305);
    banner = 'LAP 2'; bannerT = 2;
    for (let i = 0; i < 26; i++) burst(player().x - Math.cos(player().ang) * (20 + i * 7), player().y - Math.sin(player().ang) * (20 + i * 7), 2, i % 2 ? '#ff8500' : '#ffd166', 40, 0.8, 8);
    cam.x = player().x + Math.cos(player().ang) * 70; cam.y = player().y + Math.sin(player().ang) * 70;
    cam.zoom = clamp(Math.min(W, H) / 740, 0.66, 1.08);
  } else if (name === 'item') {
    state = 'race'; raceTime = 112.3; bestLap = 35.8; lastLapTime = 74.6;
    // final lap item chaos: coconut mid-flight, peel dropped, bubble up, one kart spinning
    place(karts[1], 166, -26, 3, 355); karts[1].spin = 0.8;
    place(player(), 158, 18, 3, 395); player().shield = 4.2; player().item = 'chili';
    place(karts[6], 150, -40, 3, 345); place(karts[3], 146, 42, 3, 338);
    place(karts[2], 140, -8, 3, 330); place(karts[4], 134, 30, 3, 320);
    place(karts[5], 128, -34, 3, 312); place(karts[7], 122, 14, 3, 300);
    const pc = CENTER[162];
    projectiles = [{ x: pc.x + pc.nx * -10, y: pc.y + pc.ny * -10, vx: 500, vy: 0, owner: 0, life: 1.4 }];
    const bc = CENTER[152];
    peels = [{ x: bc.x + bc.nx * 6, y: bc.y + bc.ny * 6, owner: 6, age: 2 }];
    floater(player().x, player().y - 58, 'BUBBLE SHIELD UP!', '#aef3ff');
    burst(karts[1].x, karts[1].y, 22, '#ffe66d', 210, 0.9, 6);
    banner = 'FINAL LAP!'; bannerT = 2;
    cam.x = player().x + 40; cam.y = player().y - 30;
    cam.zoom = clamp(Math.min(W, H) / 740, 0.66, 1.08);
  } else if (name === 'finish') {
    state = 'finish'; raceTime = 108.4; bestLap = 34.9;
    place(player(), 4, -14, 3, 430); player().finished = 1; player().finishTime = 108.4; player().boost = 0.7;
    place(karts[1], N - 9, 30, 3, 368); place(karts[3], N - 16, -36, 3, 356);
    place(karts[6], N - 24, 8, 3, 344); place(karts[2], N - 33, -18, 3, 332);
    place(karts[4], N - 42, 38, 3, 320); place(karts[5], N - 51, -30, 3, 308); place(karts[7], N - 60, 16, 3, 296);
    finishOrder = [player()];
    for (let i = 0; i < 70; i++) burst(player().x + (rnd() - 0.5) * 420, player().y - 60 - rnd() * 200, 2, ['#ffd166', '#06d6a0', '#ef476f', '#aef3ff'][i % 4], 60, 1.4, 6);
    cam.x = player().x; cam.y = player().y - 40;
    cam.zoom = clamp(Math.min(W, H) / 800, 0.62, 1.02);
  } else { // title
    state = 'title';
    place(player(), 96, -6, 1, 0);
    place(karts[1], 104, -30, 1, 0); place(karts[3], 100, 34, 1, 0);
    place(karts[6], 88, 40, 1, 0); place(karts[2], 84, -44, 1, 0);
    place(karts[4], 78, 12, 1, 0); place(karts[5], 72, -20, 1, 0); place(karts[7], 66, 30, 1, 0);
    cam.x = player().x; cam.y = player().y; cam.zoom = clamp(Math.min(W, H) / 780, 0.62, 1.05);
  }
  render();
}
if (SHOT) {
  pose(SHOT);
} else {
  cam.x = player().x; cam.y = player().y; cam.zoom = 0.9;
  let last = performance.now();
  const frame = now => {
    const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
    simT += dt;
    if (state !== 'title') update(dt);
    else { // gentle title pan over the grid
      cam.x = lerp(cam.x, CENTER[96].x, dt * 0.6); cam.y = lerp(cam.y, CENTER[96].y, dt * 0.6);
      cam.zoom = lerp(cam.zoom, clamp(Math.min(W, H) / 780, 0.62, 1.05), dt);
      if (!karts[0].titlePosed) { pose('title'); state = 'title'; karts[0].titlePosed = true; }
    }
    render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
